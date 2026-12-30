// Package trips stores the owner's private door-to-door durations for the
// departure calculator. How long the owner takes to reach a station hints at
// where they live, so these numbers exist only in the database and are served
// only to the owner; never put real ones in source, tests or logs.
package trips

import (
	"errors"
	"regexp"
)

const (
	// maxMinutes bounds one saved duration to a day.
	maxMinutes = 1440
	// maxKeyLength is the maximum step key length in bytes.
	maxKeyLength = 80
	// maxEntriesPerSave bounds one save request.
	maxEntriesPerSave = 100
	// maxSavedKeys bounds the whole table.
	maxSavedKeys = 500
)

// stepKeyPattern matches 2 to 4 kebab-case segments joined by "/". The plan
// structure behind the keys belongs to the frontend.
var stepKeyPattern = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*){1,3}$`)

// errMinutesInvalid covers every rejected save. It deliberately does not say
// which key or value was at fault.
var errMinutesInvalid = errors.New("departure minutes are invalid")

// Minutes maps a step key to its duration in minutes.
type Minutes map[string]int

func (m Minutes) validate() error {
	if len(m) == 0 || len(m) > maxEntriesPerSave {
		return errMinutesInvalid
	}
	for key, value := range m {
		if len(key) > maxKeyLength || !stepKeyPattern.MatchString(key) || value < 0 || value > maxMinutes {
			return errMinutesInvalid
		}
	}
	return nil
}
