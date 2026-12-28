package stardew

import (
	"os"
	"slices"
	"strings"
	"testing"
)

func newTestCatalog(t *testing.T) *bundleCatalog {
	t.Helper()
	catalog, err := parseBundleCatalog(bundlesJSON)
	if err != nil {
		t.Fatal(err)
	}
	return catalog
}

func TestBundleCatalogMatchesFrontend(t *testing.T) {
	source, err := os.ReadFile("../../../frontend/src/features/stardew/data/bundles.json")
	if err != nil {
		t.Fatal(err)
	}
	if string(source) != bundlesJSON {
		t.Fatal("the embedded bundle catalog is out of date; run from the repository root: cp frontend/src/features/stardew/data/bundles.json internal/features/stardew/bundles.json")
	}
}

func TestParseBundleCatalogRejectsUnusableData(t *testing.T) {
	const template = `{"rooms":[{"id":"r","bundles":[{"id":"b","slots":SLOTS,"items":[{"id":"ITEM","quality":QUALITY},{"id":"y","quality":null}]}]}]}`
	for name, test := range map[string]struct {
		slots, item, quality string
		ok                   bool
	}{
		"valid":           {"2", "x", `"gold"`, true},
		"too many slots":  {"3", "x", "null", false},
		"no slots":        {"0", "x", "null", false},
		"malformed key":   {"2", "X!", "null", false},
		"repeated key":    {"2", "y", "null", false},
		"unknown quality": {"2", "x", `"iridium"`, false},
		"not JSON":        {"", "x", "null", false},
	} {
		data := strings.NewReplacer("SLOTS", test.slots, "ITEM", test.item, "QUALITY", test.quality).Replace(template)
		if _, err := parseBundleCatalog(data); (err == nil) != test.ok {
			t.Errorf("%s: err = %v", name, err)
		}
	}
	if _, err := parseBundleCatalog(`{"rooms":[]}`); err == nil {
		t.Error("a catalog without rooms was accepted")
	}
}

func TestResolveItem(t *testing.T) {
	catalog := newTestCatalog(t)
	const wood, wood2 = "crafts-room/construction/wood", "crafts-room/construction/wood-2"
	for _, test := range []struct {
		name         string
		item, bundle string
		collected    []string
		unmark       bool

		match        string
		candidates   []string
		bundleMissed bool
		suggestions  []string
	}{
		{name: "by key", item: " pantry/spring-crops/parsnip ", match: "pantry/spring-crops/parsnip"},
		{name: "unique name", item: " 野山葵 ", match: "crafts-room/spring-foraging/wild-horseradish"},
		{name: "ambiguous name", item: "防风草", candidates: []string{"pantry/spring-crops/parsnip", "pantry/quality-crops/parsnip"}},
		{name: "bundle name", item: "防风草", bundle: "高品质作物收集包", match: "pantry/quality-crops/parsnip"},
		{name: "bundle name without suffix", item: "防风草", bundle: "春季作物", match: "pantry/spring-crops/parsnip"},
		{name: "bundle id", item: "防风草", bundle: "quality-crops", match: "pantry/quality-crops/parsnip"},
		{name: "vault", item: "金币", bundle: "2,500金收集包", match: "vault/vault-2500/gold-2500"},
		{name: "wrong bundle", item: "野山葵", bundle: "湖鱼收集包", candidates: []string{"crafts-room/spring-foraging/wild-horseradish"}, bundleMissed: true},
		{name: "same slots, none collected", item: "木材", match: wood},
		{name: "same slots, first collected", item: "木材", collected: []string{wood}, match: wood2},
		{name: "same slots, all collected", item: "木材", collected: []string{wood, wood2}, match: wood},
		{name: "unmark, second collected", item: "木材", collected: []string{wood2}, unmark: true, match: wood2},
		{name: "unmark, none collected", item: "木材", unmark: true, match: wood},
		{name: "part of a name", item: "鹦鹉", suggestions: []string{"鹦鹉螺"}},
		{name: "contains a name", item: "金星南瓜", suggestions: []string{"南瓜"}},
		{name: "unknown", item: "钻石"},
		{name: "unknown key", item: "pantry/spring-crops/diamond"},
	} {
		t.Run(test.name, func(t *testing.T) {
			got := catalog.resolve(test.item, test.bundle, newCollectedKeys(test.collected), !test.unmark)
			match := ""
			if got.match != nil {
				match = got.match.item.key
			}
			var candidates []string
			for _, candidate := range got.candidates {
				candidates = append(candidates, candidate.item.key)
			}
			if match != test.match || !slices.Equal(candidates, test.candidates) || got.bundleMissed != test.bundleMissed || !slices.Equal(got.suggestions, test.suggestions) {
				t.Fatalf("match = %q candidates = %v bundleMissed = %v suggestions = %v", match, candidates, got.bundleMissed, got.suggestions)
			}
		})
	}
	if got := catalog.resolve("鱼", "", nil, true); len(got.suggestions) != maxSuggestions {
		t.Fatalf("suggestions are not capped: %v", got.suggestions)
	}
}

func TestBundleProgress(t *testing.T) {
	catalog := newTestCatalog(t)
	room := catalog.Rooms[0]
	exotic := room.Bundles[len(room.Bundles)-1]
	var keys []string
	for i, item := range exotic.Items {
		collected := newCollectedKeys(append(keys, "gone/from/catalog"))
		if got := exotic.progress(collected); got != min(i, exotic.Slots) || exotic.complete(collected) != (i >= exotic.Slots) {
			t.Fatalf("%d items: progress = %d complete = %v", i, got, exotic.complete(collected))
		}
		keys = append(keys, item.key)
	}
	if room.complete(newCollectedKeys(keys)) {
		t.Fatal("one bundle completed the whole room")
	}
}
