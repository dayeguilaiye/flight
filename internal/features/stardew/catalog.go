package stardew

import (
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
)

// bundlesJSON is a byte copy of the frontend's catalog, which stays the source
// of truth; a test fails when the two differ.
//
//go:embed bundles.json
var bundlesJSON string

const (
	// maxSuggestions bounds the "did you mean" list for an unknown item.
	maxSuggestions = 8
	// bundleSuffix ends every bundle name and is easily left out by a caller.
	bundleSuffix = "收集包"
)

// itemQuality is the lowest quality a bundle accepts; empty means any.
type itemQuality string

const (
	qualityAny    itemQuality = ""
	qualitySilver itemQuality = "silver"
	qualityGold   itemQuality = "gold"
)

func (q itemQuality) valid() bool {
	return q == qualityAny || q == qualitySilver || q == qualityGold
}

// bundleCatalog is the Community Center: rooms, their bundles and the items
// each bundle takes. It is read-only after parsing.
type bundleCatalog struct {
	Rooms []*catalogRoom `json:"rooms"`
}

type catalogRoom struct {
	ID      string           `json:"id"`
	Name    string           `json:"name"`
	Reward  string           `json:"reward"`
	Bundles []*catalogBundle `json:"bundles"`
}

type catalogBundle struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	// Slots is how many of Items the bundle needs.
	Slots  int            `json:"slots"`
	Reward string         `json:"reward"`
	Items  []*catalogItem `json:"items"`
}

type catalogItem struct {
	ID       string      `json:"id"`
	Name     string      `json:"name"`
	Quantity int         `json:"quantity"`
	Quality  itemQuality `json:"quality"`
	Seasons  []Season    `json:"seasons"`
	Source   string      `json:"source"`
	Tips     []string    `json:"tips"`

	// key is "room/bundle/item", under which the collected state is stored.
	key string
}

// collectedKeys is the set of item keys already handed in.
type collectedKeys map[string]bool

func newCollectedKeys(keys []string) collectedKeys {
	collected := make(collectedKeys, len(keys))
	for _, key := range keys {
		collected[key] = true
	}
	return collected
}

// parseBundleCatalog decodes the catalog and checks what the tools rely on.
func parseBundleCatalog(data string) (*bundleCatalog, error) {
	var catalog bundleCatalog
	if err := json.Unmarshal([]byte(data), &catalog); err != nil {
		return nil, fmt.Errorf("parse bundle catalog: %w", err)
	}
	if len(catalog.Rooms) == 0 {
		return nil, errors.New("parse bundle catalog: no rooms")
	}
	seen := map[string]bool{}
	for _, room := range catalog.Rooms {
		for _, bundle := range room.Bundles {
			if bundle.Slots < 1 || bundle.Slots > len(bundle.Items) {
				return nil, fmt.Errorf("parse bundle catalog: bundle %q cannot fill %d slots", bundle.ID, bundle.Slots)
			}
			for _, item := range bundle.Items {
				item.key = room.ID + "/" + bundle.ID + "/" + item.ID
				if !validItemKey(item.key) || seen[item.key] {
					return nil, fmt.Errorf("parse bundle catalog: item key %q is malformed or repeated", item.key)
				}
				if !item.Quality.valid() {
					return nil, fmt.Errorf("parse bundle catalog: item %q has an unknown quality", item.key)
				}
				seen[item.key] = true
			}
		}
	}
	return &catalog, nil
}

// progress counts the filled slots; items beyond the slots do not count.
func (b *catalogBundle) progress(collected collectedKeys) int {
	count := 0
	for _, item := range b.Items {
		if collected[item.key] {
			count++
		}
	}
	return min(count, b.Slots)
}

func (b *catalogBundle) complete(collected collectedKeys) bool {
	return b.progress(collected) == b.Slots
}

func (b *catalogBundle) called(name string) bool {
	return name == b.Name || name == b.ID || name == strings.TrimSuffix(b.Name, bundleSuffix)
}

func (r *catalogRoom) complete(collected collectedKeys) bool {
	for _, bundle := range r.Bundles {
		if !bundle.complete(collected) {
			return false
		}
	}
	return true
}

// catalogEntry is an item together with the bundle and room that need it.
type catalogEntry struct {
	room   *catalogRoom
	bundle *catalogBundle
	item   *catalogItem
}

// filter returns the entries that keep accepts, in catalog order.
func (c *bundleCatalog) filter(keep func(catalogEntry) bool) []catalogEntry {
	var entries []catalogEntry
	for _, room := range c.Rooms {
		for _, bundle := range room.Bundles {
			for _, item := range bundle.Items {
				if entry := (catalogEntry{room, bundle, item}); keep(entry) {
					entries = append(entries, entry)
				}
			}
		}
	}
	return entries
}

// named returns the entries with exactly this item name.
func (c *bundleCatalog) named(name string) []catalogEntry {
	return c.filter(func(entry catalogEntry) bool { return entry.item.Name == name })
}

// similar returns the entries whose name contains the query or is part of it.
func (c *bundleCatalog) similar(query string) []catalogEntry {
	return c.filter(func(entry catalogEntry) bool {
		return strings.Contains(entry.item.Name, query) || strings.Contains(query, entry.item.Name)
	})
}

// search finds entries for a reader: exact names first, similar names otherwise.
func (c *bundleCatalog) search(name string) []catalogEntry {
	if exact := c.named(name); len(exact) > 0 {
		return exact
	}
	return c.similar(name)
}

// resolution is the outcome of looking for the one item a caller means.
type resolution struct {
	// match is nil when no single item could be chosen.
	match *catalogEntry
	// candidates are the items the caller has to choose from.
	candidates []catalogEntry
	// bundleMissed is set when the named bundle does not take the item;
	// candidates then lists where the item is needed.
	bundleMissed bool
	// suggestions are similar item names, when nothing has the given name.
	suggestions []string
}

// resolve finds the item a caller means by an item key or an item name, the
// latter narrowed by a bundle name or id when bundle is not empty. want is the
// collected state about to be set: it decides between identical slots.
func (c *bundleCatalog) resolve(item, bundle string, collected collectedKeys, want bool) resolution {
	item, bundle = strings.TrimSpace(item), strings.TrimSpace(bundle)
	if byKey := c.filter(func(entry catalogEntry) bool { return entry.item.key == item }); len(byKey) == 1 {
		return resolution{match: &byKey[0]}
	}

	named := c.named(item)
	if len(named) == 0 {
		return resolution{suggestions: c.suggest(item)}
	}
	candidates := named
	if bundle != "" {
		candidates = slices.DeleteFunc(slices.Clone(named), func(entry catalogEntry) bool { return !entry.bundle.called(bundle) })
		if len(candidates) == 0 {
			return resolution{candidates: named, bundleMissed: true}
		}
	}
	first := candidates[0]
	for _, candidate := range candidates[1:] {
		if candidate.bundle != first.bundle || candidate.item.Quantity != first.item.Quantity || candidate.item.Quality != first.item.Quality {
			return resolution{candidates: candidates}
		}
	}
	// Identical slots of one bundle: take the first that the change would affect.
	for i := range candidates {
		if collected[candidates[i].item.key] != want {
			return resolution{match: &candidates[i]}
		}
	}
	return resolution{match: &first}
}

func (c *bundleCatalog) suggest(query string) []string {
	var names []string
	for _, entry := range c.similar(query) {
		if !slices.Contains(names, entry.item.Name) {
			names = append(names, entry.item.Name)
		}
		if len(names) == maxSuggestions {
			break
		}
	}
	return names
}
