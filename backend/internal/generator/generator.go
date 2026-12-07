// Package generator implements the "fair auto-pick" for a jam round: given
// a set of instrument requirements (e.g. 1 drummer, 0-2 guitarists, 1
// bassist) and the current roster, it builds a lineup that leans toward
// whoever has played the least so far, with randomness so the same faces
// don't always end up paired together.
package generator

import (
	"math/rand"
	"sort"
)

type Requirement struct {
	Instrument string
	MinCount   int
	MaxCount   int
	SortOrder  int
}

type MusicianOption struct {
	ID          string
	Instruments []string
	PlayCount   int
}

// SlotPlan is one seat in the round: a role (instrument) and slot index
// within that role (e.g. guitarist #1 vs #2), filled or not.
type SlotPlan struct {
	Instrument string
	SlotIndex  int
	MusicianID *string
}

func instrumentSet(instruments []string) map[string]bool {
	set := make(map[string]bool, len(instruments))
	for _, i := range instruments {
		set[i] = true
	}
	return set
}

// Generate builds a full slot plan for one round. Every requirement
// contributes MaxCount slots regardless of how many get filled, so the
// caller/UI can always see where the lineup is short.
func Generate(requirements []Requirement, musicians []MusicianOption, rng *rand.Rand) []SlotPlan {
	sorted := make([]Requirement, len(requirements))
	copy(sorted, requirements)
	sort.SliceStable(sorted, func(i, j int) bool { return sorted[i].SortOrder < sorted[j].SortOrder })

	used := make(map[string]bool)
	plan := make([]SlotPlan, 0)

	for _, req := range sorted {
		candidates := make([]MusicianOption, 0)
		for _, m := range musicians {
			if used[m.ID] {
				continue
			}
			if instrumentSet(m.Instruments)[req.Instrument] {
				candidates = append(candidates, m)
			}
		}

		// Shuffle first so equal-play-count candidates tie-break randomly,
		// then stable-sort by play count so the least-played rise to the top.
		rng.Shuffle(len(candidates), func(i, j int) { candidates[i], candidates[j] = candidates[j], candidates[i] })
		sort.SliceStable(candidates, func(i, j int) bool { return candidates[i].PlayCount < candidates[j].PlayCount })

		target := req.MinCount
		if span := req.MaxCount - req.MinCount; span > 0 {
			target += rng.Intn(span + 1)
		}
		if target > len(candidates) {
			target = len(candidates)
		}

		chosen := candidates[:target]
		for _, c := range chosen {
			used[c.ID] = true
		}

		for slotIndex := 0; slotIndex < req.MaxCount; slotIndex++ {
			sp := SlotPlan{Instrument: req.Instrument, SlotIndex: slotIndex}
			if slotIndex < len(chosen) {
				id := chosen[slotIndex].ID
				sp.MusicianID = &id
			}
			plan = append(plan, sp)
		}
	}

	return plan
}

// Empty builds the same slot shape as Generate but leaves every slot
// unfilled, for the owner to assign by hand ("manual round").
func Empty(requirements []Requirement) []SlotPlan {
	plan := make([]SlotPlan, 0)
	for _, req := range requirements {
		for slotIndex := 0; slotIndex < req.MaxCount; slotIndex++ {
			plan = append(plan, SlotPlan{Instrument: req.Instrument, SlotIndex: slotIndex})
		}
	}
	return plan
}
