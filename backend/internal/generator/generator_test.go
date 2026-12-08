package generator

import (
	"math/rand"
	"testing"
)

func TestGenerateRespectsMinMax(t *testing.T) {
	reqs := []Requirement{
		{Instrument: "drums", MinCount: 1, MaxCount: 1, SortOrder: 0},
		{Instrument: "guitar", MinCount: 0, MaxCount: 2, SortOrder: 1},
		{Instrument: "bass", MinCount: 1, MaxCount: 1, SortOrder: 2},
	}
	musicians := []MusicianOption{
		{ID: "drummer-1", Instruments: []string{"drums"}},
		{ID: "guitarist-1", Instruments: []string{"guitar"}},
		{ID: "guitarist-2", Instruments: []string{"guitar"}},
		{ID: "guitarist-3", Instruments: []string{"guitar"}},
		{ID: "bassist-1", Instruments: []string{"bass"}},
	}
	rng := rand.New(rand.NewSource(1))

	for i := 0; i < 50; i++ {
		plan := Generate(reqs, musicians, rng)

		// Every requirement contributes exactly MaxCount slots, filled or not.
		counts := map[string]int{}
		filled := map[string]int{}
		for _, sp := range plan {
			counts[sp.Instrument]++
			if sp.MusicianID != nil {
				filled[sp.Instrument]++
			}
		}
		if counts["drums"] != 1 || counts["guitar"] != 2 || counts["bass"] != 1 {
			t.Fatalf("unexpected slot counts: %+v", counts)
		}
		// drums/bass have exactly one eligible candidate each and min=max=1,
		// so they must always be filled.
		if filled["drums"] != 1 {
			t.Fatalf("expected drums slot to be filled, got %d", filled["drums"])
		}
		if filled["bass"] != 1 {
			t.Fatalf("expected bass slot to be filled, got %d", filled["bass"])
		}
		if filled["guitar"] < 0 || filled["guitar"] > 2 {
			t.Fatalf("guitar fill count out of band: %d", filled["guitar"])
		}
	}
}

func TestGenerateNoDuplicateMusicianInRound(t *testing.T) {
	// A multi-instrumentalist shouldn't be double-booked into two roles in
	// the same round even though they qualify for both.
	reqs := []Requirement{
		{Instrument: "guitar", MinCount: 1, MaxCount: 1, SortOrder: 0},
		{Instrument: "bass", MinCount: 1, MaxCount: 1, SortOrder: 1},
	}
	musicians := []MusicianOption{
		{ID: "multi", Instruments: []string{"guitar", "bass"}},
	}
	rng := rand.New(rand.NewSource(2))

	for i := 0; i < 20; i++ {
		plan := Generate(reqs, musicians, rng)
		filledBy := map[string]int{}
		for _, sp := range plan {
			if sp.MusicianID != nil {
				filledBy[*sp.MusicianID]++
			}
		}
		if filledBy["multi"] > 1 {
			t.Fatalf("musician was booked into %d slots in the same round", filledBy["multi"])
		}
	}
}

func TestGenerateFairnessPrefersLeastPlayed(t *testing.T) {
	reqs := []Requirement{{Instrument: "guitar", MinCount: 1, MaxCount: 1, SortOrder: 0}}
	musicians := []MusicianOption{
		{ID: "played-a-lot", Instruments: []string{"guitar"}, PlayCount: 10},
		{ID: "never-played", Instruments: []string{"guitar"}, PlayCount: 0},
	}
	rng := rand.New(rand.NewSource(3))

	neverPlayedWins := 0
	for i := 0; i < 50; i++ {
		plan := Generate(reqs, musicians, rng)
		if plan[0].MusicianID != nil && *plan[0].MusicianID == "never-played" {
			neverPlayedWins++
		}
	}
	// Not a hard guarantee (there's a shuffle before the stable sort), but
	// the least-played candidate should win decisively more often than not.
	if neverPlayedWins < 40 {
		t.Fatalf("expected the never-played musician to be picked most of the time, won %d/50", neverPlayedWins)
	}
}

func TestSuggestRoundCountCyclesTheMostContestedRole(t *testing.T) {
	reqs := []Requirement{
		{Instrument: "drums", MinCount: 1, MaxCount: 1, SortOrder: 0},
		{Instrument: "guitar", MinCount: 0, MaxCount: 2, SortOrder: 1},
	}
	musicians := []MusicianOption{
		{ID: "d1", Instruments: []string{"drums"}},
		{ID: "g1", Instruments: []string{"guitar"}},
		{ID: "g2", Instruments: []string{"guitar"}},
		{ID: "g3", Instruments: []string{"guitar"}},
		{ID: "g4", Instruments: []string{"guitar"}},
		{ID: "g5", Instruments: []string{"guitar"}},
	}
	// drums: ceil(1/1) = 1. guitar: ceil(5/2) = 3. Expect the max, 3.
	if got := SuggestRoundCount(reqs, musicians); got != 3 {
		t.Fatalf("expected 3 suggested rounds, got %d", got)
	}
}

func TestSuggestRoundCountDefaultsToOne(t *testing.T) {
	if got := SuggestRoundCount(nil, nil); got != 1 {
		t.Fatalf("expected a default of 1 round with no requirements, got %d", got)
	}
}

func TestGenerateScheduleRotatesEveryoneEvenly(t *testing.T) {
	reqs := []Requirement{{Instrument: "guitar", MinCount: 1, MaxCount: 1, SortOrder: 0}}
	musicians := []MusicianOption{
		{ID: "g1", Instruments: []string{"guitar"}},
		{ID: "g2", Instruments: []string{"guitar"}},
		{ID: "g3", Instruments: []string{"guitar"}},
		{ID: "g4", Instruments: []string{"guitar"}},
	}
	rng := rand.New(rand.NewSource(42))

	// 8 rounds across 4 equally-qualified guitarists should land each
	// of them exactly twice — no one sits out, no one's booked thrice
	// before someone else gets a second turn.
	schedule := GenerateSchedule(reqs, musicians, 8, rng)
	if len(schedule) != 8 {
		t.Fatalf("expected 8 rounds, got %d", len(schedule))
	}

	counts := map[string]int{}
	for _, plan := range schedule {
		for _, sp := range plan {
			if sp.MusicianID != nil {
				counts[*sp.MusicianID]++
			}
		}
	}
	for _, m := range musicians {
		if counts[m.ID] != 2 {
			t.Fatalf("expected %s to play exactly twice across 8 rounds, played %d: %+v", m.ID, counts[m.ID], counts)
		}
	}
}

func TestGenerateScheduleDoesNotMutateInputSlice(t *testing.T) {
	reqs := []Requirement{{Instrument: "guitar", MinCount: 1, MaxCount: 1, SortOrder: 0}}
	musicians := []MusicianOption{{ID: "g1", Instruments: []string{"guitar"}, PlayCount: 0}}
	rng := rand.New(rand.NewSource(7))

	GenerateSchedule(reqs, musicians, 5, rng)

	if musicians[0].PlayCount != 0 {
		t.Fatalf("expected the caller's slice to be untouched, got PlayCount=%d", musicians[0].PlayCount)
	}
}

func TestEmptyAllSlotsUnfilled(t *testing.T) {
	reqs := []Requirement{
		{Instrument: "drums", MinCount: 1, MaxCount: 1, SortOrder: 0},
		{Instrument: "guitar", MinCount: 0, MaxCount: 2, SortOrder: 1},
	}
	plan := Empty(reqs)
	if len(plan) != 3 {
		t.Fatalf("expected 3 slots, got %d", len(plan))
	}
	for _, sp := range plan {
		if sp.MusicianID != nil {
			t.Fatalf("expected Empty() to leave every slot unfilled, got %+v", sp)
		}
	}
}
