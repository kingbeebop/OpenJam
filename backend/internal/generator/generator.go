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

// SuggestRoundCount picks a default number of rounds for a fresh
// schedule: enough that the most-contested role (the one with the most
// eligible musicians relative to how many of them can play per round)
// gets to cycle through everyone who plays it at least once.
func SuggestRoundCount(requirements []Requirement, musicians []MusicianOption) int {
	best := 1
	for _, req := range requirements {
		if req.MaxCount <= 0 {
			continue
		}
		pool := 0
		for _, m := range musicians {
			if instrumentSet(m.Instruments)[req.Instrument] {
				pool++
			}
		}
		if pool == 0 {
			continue
		}
		rounds := (pool + req.MaxCount - 1) / req.MaxCount // ceil
		if rounds > best {
			best = rounds
		}
	}
	return best
}

// GenerateSchedule builds a whole set of rounds at once instead of one
// at a time: each round's picks feed forward into a local play-count
// tally that the next round's Generate() call sees, so — starting from
// whatever's already true historically — fairness compounds across the
// entire schedule. A role with more willing players than it has slots
// for cycles through everyone before anyone repeats; a role with
// exactly as many players as it needs (the one drummer who's required
// every round) simply repeats every time, which is the correct,
// unavoidable outcome rather than a bug.
func GenerateSchedule(requirements []Requirement, musicians []MusicianOption, numRounds int, rng *rand.Rand) [][]SlotPlan {
	pool := make([]MusicianOption, len(musicians))
	copy(pool, musicians)
	byID := make(map[string]*MusicianOption, len(pool))
	for i := range pool {
		byID[pool[i].ID] = &pool[i]
	}

	schedule := make([][]SlotPlan, numRounds)
	for i := 0; i < numRounds; i++ {
		plan := Generate(requirements, pool, rng)
		schedule[i] = plan
		for _, sp := range plan {
			if sp.MusicianID != nil {
				byID[*sp.MusicianID].PlayCount++
			}
		}
	}
	return schedule
}
