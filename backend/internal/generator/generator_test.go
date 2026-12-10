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
		plan := Generate(reqs, musicians, Options{}, rng)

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
		plan := Generate(reqs, musicians, Options{}, rng)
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
		plan := Generate(reqs, musicians, Options{}, rng)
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
	// Opt out of the default flex-fill floor (quartet=4) — with exactly
	// 4 musicians in the pool it would otherwise sweep everyone into
	// every round via flex slots, defeating this test's single-role
	// rotation assertion.
	zero := 0
	opts := Options{MinMembers: &zero}

	// 8 rounds across 4 equally-qualified guitarists should land each
	// of them exactly twice — no one sits out, no one's booked thrice
	// before someone else gets a second turn.
	schedule := GenerateSchedule(reqs, musicians, 8, opts, rng)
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

	GenerateSchedule(reqs, musicians, 5, Options{}, rng)

	if musicians[0].PlayCount != 0 {
		t.Fatalf("expected the caller's slice to be untouched, got PlayCount=%d", musicians[0].PlayCount)
	}
}

func TestGenerateMaxMembersTrimsDownWithoutBreakingRoleMins(t *testing.T) {
	// 1 required drummer, 0-4 guitarists, roster has 1 drummer + 4
	// guitarists. With MaxMembers=2, total must shrink to 2 even though
	// the guitar band alone could offer up to 4 — but the drummer's own
	// min=1 must always survive the trim.
	reqs := []Requirement{
		{Instrument: "drums", MinCount: 1, MaxCount: 1, SortOrder: 0},
		{Instrument: "guitar", MinCount: 0, MaxCount: 4, SortOrder: 1},
	}
	musicians := []MusicianOption{
		{ID: "drummer", Instruments: []string{"drums"}},
		{ID: "g1", Instruments: []string{"guitar"}},
		{ID: "g2", Instruments: []string{"guitar"}},
		{ID: "g3", Instruments: []string{"guitar"}},
		{ID: "g4", Instruments: []string{"guitar"}},
	}
	rng := rand.New(rand.NewSource(11))
	max := 2
	opts := Options{MaxMembers: &max}

	for i := 0; i < 30; i++ {
		plan := Generate(reqs, musicians, opts, rng)
		filled := 0
		drummerFilled := false
		for _, sp := range plan {
			if sp.MusicianID != nil {
				filled++
				if sp.Instrument == "drums" {
					drummerFilled = true
				}
			}
		}
		// MaxMembers is a ceiling, not a forced target — the random
		// per-requirement pick can legitimately land under it with no
		// trimming needed at all. What must always hold: never over the
		// ceiling, and the drummer's own MinCount=1 always survives.
		if filled > max {
			t.Fatalf("expected at most %d filled slots under MaxMembers, got %d", max, filled)
		}
		if !drummerFilled {
			t.Fatalf("expected the drummer's own MinCount=1 to survive the headcount trim")
		}
	}
}

func TestGenerateMinMembersTopsUpWithoutExceedingRoleMax(t *testing.T) {
	// 0-1 drummer, 0-1 bassist, roster has 1 of each. Both default to a
	// random 0 or 1; MinMembers=2 should force both slots to fill
	// whenever there's slack to do so and candidates exist.
	reqs := []Requirement{
		{Instrument: "drums", MinCount: 0, MaxCount: 1, SortOrder: 0},
		{Instrument: "bass", MinCount: 0, MaxCount: 1, SortOrder: 1},
	}
	musicians := []MusicianOption{
		{ID: "drummer", Instruments: []string{"drums"}},
		{ID: "bassist", Instruments: []string{"bass"}},
	}
	rng := rand.New(rand.NewSource(12))
	min := 2
	opts := Options{MinMembers: &min}

	for i := 0; i < 30; i++ {
		plan := Generate(reqs, musicians, opts, rng)
		filled := 0
		for _, sp := range plan {
			if sp.MusicianID != nil {
				filled++
			}
		}
		if filled != 2 {
			t.Fatalf("expected both slots filled to satisfy MinMembers=2, got %d", filled)
		}
	}
}

func TestGenerateMinMembersStopsAtRoleMaxWhenNoOneElseIsEligible(t *testing.T) {
	// Only one drummer exists at all, MaxCount=1 for drums — MinMembers
	// can ask for more total members than the roster can actually
	// supply; it should fill what it can and stop, not loop forever.
	reqs := []Requirement{{Instrument: "drums", MinCount: 0, MaxCount: 1, SortOrder: 0}}
	musicians := []MusicianOption{{ID: "drummer", Instruments: []string{"drums"}}}
	rng := rand.New(rand.NewSource(13))
	min := 5
	opts := Options{MinMembers: &min}

	plan := Generate(reqs, musicians, opts, rng)
	filled := 0
	for _, sp := range plan {
		if sp.MusicianID != nil {
			filled++
		}
	}
	if filled != 1 {
		t.Fatalf("expected the single eligible drummer filled and no infinite loop, got %d filled", filled)
	}
}

func TestGenerateZeroRequirementsStillProducesQuartetFromWholePool(t *testing.T) {
	musicians := []MusicianOption{
		{ID: "a", Instruments: []string{"drums"}},
		{ID: "b", Instruments: []string{"guitar"}},
		{ID: "c", Instruments: []string{}}, // no instruments at all — flex doesn't care
		{ID: "d", Instruments: []string{"vocals"}},
		{ID: "e", Instruments: []string{"bass"}},
	}
	rng := rand.New(rand.NewSource(20))

	plan := Generate(nil, musicians, Options{}, rng)
	if len(plan) != DefaultMinBandSize {
		t.Fatalf("expected %d slots, got %d", DefaultMinBandSize, len(plan))
	}
	filled := 0
	for _, sp := range plan {
		if sp.Instrument != FlexInstrument {
			t.Fatalf("expected every slot to be a flex slot with zero requirements, got %+v", sp)
		}
		if sp.MusicianID != nil {
			filled++
		}
	}
	if filled != DefaultMinBandSize {
		t.Fatalf("expected all %d flex slots filled from a pool of 5, got %d", DefaultMinBandSize, filled)
	}
}

func TestGenerateFlexDegradesGracefullyWithSmallPool(t *testing.T) {
	musicians := []MusicianOption{
		{ID: "a", Instruments: []string{"drums"}},
		{ID: "b", Instruments: []string{"guitar"}},
	}
	rng := rand.New(rand.NewSource(21))

	plan := Generate(nil, musicians, Options{}, rng)
	if len(plan) != DefaultMinBandSize {
		t.Fatalf("expected %d slots even with a small pool, got %d", DefaultMinBandSize, len(plan))
	}
	filled := 0
	for _, sp := range plan {
		if sp.MusicianID != nil {
			filled++
		}
	}
	if filled != 2 {
		t.Fatalf("expected exactly the 2 available musicians filled, got %d", filled)
	}
}

func TestGenerateFlexDegradesGracefullyWithEmptyPool(t *testing.T) {
	rng := rand.New(rand.NewSource(22))

	plan := Generate(nil, nil, Options{}, rng)
	if len(plan) != DefaultMinBandSize {
		t.Fatalf("expected %d unfilled placeholder slots with an empty pool, got %d", DefaultMinBandSize, len(plan))
	}
	for _, sp := range plan {
		if sp.MusicianID != nil {
			t.Fatalf("expected every slot to be unfilled with an empty pool, got %+v", sp)
		}
	}
}

func TestGenerateFlexFloorAppliesEvenWithOnlyMaxMembersSet(t *testing.T) {
	// No explicit MinMembers — only a MaxMembers ceiling well above the
	// default floor. Per the decided scope, the quartet-of-4 default
	// still applies; only an explicit MinMembers suppresses it.
	musicians := make([]MusicianOption, 6)
	for i := range musicians {
		musicians[i] = MusicianOption{ID: string(rune('a' + i))}
	}
	rng := rand.New(rand.NewSource(23))
	max := 10
	plan := Generate(nil, musicians, Options{MaxMembers: &max}, rng)
	if len(plan) != DefaultMinBandSize {
		t.Fatalf("expected the default quartet floor to still apply with only MaxMembers set, got %d slots", len(plan))
	}
}

func TestGenerateFlexHonorsExplicitMinMembersOverDefault(t *testing.T) {
	musicians := make([]MusicianOption, 6)
	for i := range musicians {
		musicians[i] = MusicianOption{ID: string(rune('a' + i))}
	}
	rng := rand.New(rand.NewSource(24))
	min := 6
	plan := Generate(nil, musicians, Options{MinMembers: &min}, rng)
	if len(plan) != 6 {
		t.Fatalf("expected an explicit MinMembers=6 to win over the default floor of %d, got %d slots", DefaultMinBandSize, len(plan))
	}
}

func TestGenerateFlexNeverDoubleBooksAcrossStructuredAndFlex(t *testing.T) {
	reqs := []Requirement{{Instrument: "drums", MinCount: 1, MaxCount: 1, SortOrder: 0}}
	musicians := []MusicianOption{
		{ID: "drummer", Instruments: []string{"drums"}},
		{ID: "x1"}, {ID: "x2"}, {ID: "x3"}, {ID: "x4"},
	}
	rng := rand.New(rand.NewSource(25))

	for i := 0; i < 20; i++ {
		plan := Generate(reqs, musicians, Options{}, rng)
		seen := map[string]int{}
		for _, sp := range plan {
			if sp.MusicianID != nil {
				seen[*sp.MusicianID]++
			}
		}
		for id, n := range seen {
			if n > 1 {
				t.Fatalf("musician %s booked into %d slots (structured + flex) in the same round", id, n)
			}
		}
	}
}

func TestEmptyRespectsExplicitMaxMembersCeiling(t *testing.T) {
	reqs := []Requirement{{Instrument: "drums", MinCount: 1, MaxCount: 1, SortOrder: 0}}
	max := 1
	plan := Empty(reqs, Options{MaxMembers: &max})
	if len(plan) != 1 {
		t.Fatalf("expected no flex padding beyond the MaxMembers ceiling of 1, got %d slots", len(plan))
	}
}

func TestEmptyAllSlotsUnfilled(t *testing.T) {
	reqs := []Requirement{
		{Instrument: "drums", MinCount: 1, MaxCount: 1, SortOrder: 0},
		{Instrument: "guitar", MinCount: 0, MaxCount: 2, SortOrder: 1},
	}
	// 3 structured slots fall short of the default quartet floor, so
	// Empty() should add exactly 1 unfilled flex placeholder on top.
	plan := Empty(reqs, Options{})
	if len(plan) != 4 {
		t.Fatalf("expected 4 slots (3 structured + 1 flex), got %d", len(plan))
	}
	flexCount := 0
	for _, sp := range plan {
		if sp.MusicianID != nil {
			t.Fatalf("expected Empty() to leave every slot unfilled, got %+v", sp)
		}
		if sp.Instrument == FlexInstrument {
			flexCount++
		}
	}
	if flexCount != 1 {
		t.Fatalf("expected exactly 1 flex placeholder, got %d", flexCount)
	}
}
