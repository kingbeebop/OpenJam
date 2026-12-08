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

// Options carries jam-level constraints that apply across every
// requirement in a round at once, on top of (not instead of) each
// requirement's own min/max. Nil fields mean "no extra constraint."
type Options struct {
	MinMembers *int
	MaxMembers *int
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
func Generate(requirements []Requirement, musicians []MusicianOption, opts Options, rng *rand.Rand) []SlotPlan {
	sorted := make([]Requirement, len(requirements))
	copy(sorted, requirements)
	sort.SliceStable(sorted, func(i, j int) bool { return sorted[i].SortOrder < sorted[j].SortOrder })

	used := make(map[string]bool)
	// chosen[i] / pools[i] line up with sorted[i]. pools[i] is the full
	// ranked (least-played-first) candidate list for that requirement —
	// chosen[i] is a prefix of it; the rest is what balanceHeadcount
	// draws on to top a round up to MinMembers.
	chosen := make([][]MusicianOption, len(sorted))
	pools := make([][]MusicianOption, len(sorted))

	for i, req := range sorted {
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
		rng.Shuffle(len(candidates), func(a, b int) { candidates[a], candidates[b] = candidates[b], candidates[a] })
		sort.SliceStable(candidates, func(a, b int) bool { return candidates[a].PlayCount < candidates[b].PlayCount })
		pools[i] = candidates

		target := req.MinCount
		if span := req.MaxCount - req.MinCount; span > 0 {
			target += rng.Intn(span + 1)
		}
		if target > len(candidates) {
			target = len(candidates)
		}

		chosen[i] = append([]MusicianOption{}, candidates[:target]...)
		for _, c := range chosen[i] {
			used[c.ID] = true
		}
	}

	balanceHeadcount(sorted, chosen, pools, used, opts)

	plan := make([]SlotPlan, 0)
	for i, req := range sorted {
		for slotIndex := 0; slotIndex < req.MaxCount; slotIndex++ {
			sp := SlotPlan{Instrument: req.Instrument, SlotIndex: slotIndex}
			if slotIndex < len(chosen[i]) {
				id := chosen[i][slotIndex].ID
				sp.MusicianID = &id
			}
			plan = append(plan, sp)
		}
	}

	return plan
}

func totalChosen(chosen [][]MusicianOption) int {
	n := 0
	for _, c := range chosen {
		n += len(c)
	}
	return n
}

// balanceHeadcount nudges the total number of filled slots across every
// requirement into [MinMembers, MaxMembers], without ever pushing a
// single requirement below its own MinCount or above its own MaxCount
// — a role's own band always wins over the jam-wide headcount target
// if the two can't both be satisfied (e.g. MaxMembers set lower than
// the sum of every requirement's MinCount).
func balanceHeadcount(reqs []Requirement, chosen, pools [][]MusicianOption, used map[string]bool, opts Options) {
	if opts.MaxMembers != nil {
		for totalChosen(chosen) > *opts.MaxMembers {
			// Trim the single most-played removable pick across every
			// requirement that has slack above its own MinCount — fairest
			// seat to give up is whoever's already played the most.
			bestReq, bestIdx, bestPlayCount := -1, -1, -1
			for i, req := range reqs {
				if len(chosen[i]) <= req.MinCount {
					continue
				}
				for j, c := range chosen[i] {
					if c.PlayCount > bestPlayCount {
						bestReq, bestIdx, bestPlayCount = i, j, c.PlayCount
					}
				}
			}
			if bestReq == -1 {
				break // every requirement is already at its own minimum
			}
			removed := chosen[bestReq][bestIdx]
			chosen[bestReq] = append(chosen[bestReq][:bestIdx], chosen[bestReq][bestIdx+1:]...)
			delete(used, removed.ID)
		}
	}

	if opts.MinMembers != nil {
		for totalChosen(chosen) < *opts.MinMembers {
			addedAny := false
			for i, req := range reqs {
				if len(chosen[i]) >= req.MaxCount {
					continue
				}
				for _, cand := range pools[i] {
					if used[cand.ID] {
						continue
					}
					chosen[i] = append(chosen[i], cand)
					used[cand.ID] = true
					addedAny = true
					break
				}
				if totalChosen(chosen) >= *opts.MinMembers {
					break
				}
			}
			if !addedAny {
				break // no eligible, unused candidate left anywhere with slack
			}
		}
	}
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
func GenerateSchedule(requirements []Requirement, musicians []MusicianOption, numRounds int, opts Options, rng *rand.Rand) [][]SlotPlan {
	pool := make([]MusicianOption, len(musicians))
	copy(pool, musicians)
	byID := make(map[string]*MusicianOption, len(pool))
	for i := range pool {
		byID[pool[i].ID] = &pool[i]
	}

	schedule := make([][]SlotPlan, numRounds)
	for i := 0; i < numRounds; i++ {
		plan := Generate(requirements, pool, opts, rng)
		schedule[i] = plan
		for _, sp := range plan {
			if sp.MusicianID != nil {
				byID[*sp.MusicianID].PlayCount++
			}
		}
	}
	return schedule
}
