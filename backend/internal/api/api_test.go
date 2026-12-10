package api

import (
	"net/http"
	"testing"
)

func TestCreateAndGetJam(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)

	slug, ownerToken := createTestJam(t, c, "Test Jam Create")
	if slug == "" || ownerToken == "" {
		t.Fatalf("expected a slug and owner token, got slug=%q ownerToken=%q", slug, ownerToken)
	}

	resp := c.do(http.MethodGet, "/api/jams/"+slug, nil, "")
	if resp.Status != http.StatusOK {
		t.Fatalf("expected 200 fetching jam, got %d: %s", resp.Status, resp.Raw)
	}
	jam, _ := resp.Body["jam"].(map[string]any)
	if jam["ownerToken"] != nil && jam["ownerToken"] != "" {
		t.Fatalf("owner token must never be returned on the public GET endpoint, got %v", jam["ownerToken"])
	}
	if jam["status"] != "registration" {
		t.Fatalf("expected a fresh jam to be in registration, got %v", jam["status"])
	}

	instruments, _ := resp.Body["instruments"].([]any)
	if len(instruments) == 0 {
		t.Fatalf("expected the default instrument catalog to be seeded")
	}
}

func TestGetJamNotFound(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)

	resp := c.do(http.MethodGet, "/api/jams/does-not-exist", nil, "")
	if resp.Status != http.StatusNotFound {
		t.Fatalf("expected 404 for an unknown slug, got %d", resp.Status)
	}
}

func TestMusicianSignupUpdateDelete(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Musicians")

	addResp := c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{
		"name": "Jamie", "instruments": []string{"Guitar", "guitar", " Bass "},
	}, "")
	if addResp.Status != http.StatusCreated {
		t.Fatalf("expected 201 signing up, got %d: %s", addResp.Status, addResp.Raw)
	}
	musicianID, _ := addResp.Body["id"].(string)
	instruments, _ := addResp.Body["instruments"].([]any)
	if len(instruments) != 2 {
		t.Fatalf("expected instruments to be normalized+deduped to 2, got %v", instruments)
	}

	// Owner-only update requires the token.
	noAuth := c.do(http.MethodPut, "/api/jams/"+slug+"/musicians/"+musicianID, map[string]any{
		"name": "Jamie Updated", "instruments": []string{"drums"},
	}, "")
	if noAuth.Status != http.StatusForbidden {
		t.Fatalf("expected 403 without an owner token, got %d", noAuth.Status)
	}

	upd := c.do(http.MethodPut, "/api/jams/"+slug+"/musicians/"+musicianID, map[string]any{
		"name": "Jamie Updated", "instruments": []string{"drums"},
	}, ownerToken)
	if upd.Status != http.StatusOK {
		t.Fatalf("expected 200 updating musician, got %d: %s", upd.Status, upd.Raw)
	}
	if upd.Body["name"] != "Jamie Updated" {
		t.Fatalf("expected updated name, got %v", upd.Body["name"])
	}

	del := c.do(http.MethodDelete, "/api/jams/"+slug+"/musicians/"+musicianID, nil, ownerToken)
	if del.Status != http.StatusNoContent {
		t.Fatalf("expected 204 deleting musician, got %d", del.Status)
	}

	delAgain := c.do(http.MethodDelete, "/api/jams/"+slug+"/musicians/"+musicianID, nil, ownerToken)
	if delAgain.Status != http.StatusNotFound {
		t.Fatalf("expected 404 deleting an already-deleted musician, got %d", delAgain.Status)
	}
}

func TestMusicianSelfService(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, _ := createTestJam(t, c, "Test Jam Self Service")

	addResp := c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{
		"name": "Sam", "instruments": []string{"bass"},
	}, "")
	musicianID, _ := addResp.Body["id"].(string)

	selfResp := c.do(http.MethodGet, "/api/jams/"+slug+"/musicians/"+musicianID+"/self", nil, "")
	if selfResp.Status != http.StatusOK {
		t.Fatalf("expected 200 fetching self, got %d: %s", selfResp.Status, selfResp.Raw)
	}
	if selfResp.Body["status"] != "unscheduled" {
		t.Fatalf("expected an unscheduled musician before any rounds exist, got %v", selfResp.Body["status"])
	}

	updResp := c.do(http.MethodPut, "/api/jams/"+slug+"/musicians/"+musicianID+"/self", map[string]any{
		"name": "Samantha", "instruments": []string{"bass", "vocals"},
	}, "")
	if updResp.Status != http.StatusOK {
		t.Fatalf("expected 200 self-updating, got %d: %s", updResp.Status, updResp.Raw)
	}

	dropResp := c.do(http.MethodDelete, "/api/jams/"+slug+"/musicians/"+musicianID+"/self", nil, "")
	if dropResp.Status != http.StatusNoContent {
		t.Fatalf("expected 204 dropping out, got %d", dropResp.Status)
	}

	afterDrop := c.do(http.MethodGet, "/api/jams/"+slug+"/musicians/"+musicianID+"/self", nil, "")
	if afterDrop.Status != http.StatusNotFound {
		t.Fatalf("expected 404 after dropping out, got %d", afterDrop.Status)
	}
}

func TestRequirementsValidation(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Requirements")

	bad := c.do(http.MethodPut, "/api/jams/"+slug+"/requirements", map[string]any{
		"requirements": []map[string]any{{"instrument": "drums", "minCount": 2, "maxCount": 1}},
	}, ownerToken)
	if bad.Status != http.StatusBadRequest {
		t.Fatalf("expected 400 for min > max, got %d", bad.Status)
	}

	good := c.do(http.MethodPut, "/api/jams/"+slug+"/requirements", map[string]any{
		"requirements": []map[string]any{
			{"instrument": "drums", "minCount": 1, "maxCount": 1},
			{"instrument": "guitar", "minCount": 0, "maxCount": 2},
		},
	}, ownerToken)
	if good.Status != http.StatusOK {
		t.Fatalf("expected 200 saving valid requirements, got %d: %s", good.Status, good.Raw)
	}

	var reqs []map[string]any
	c.decode(good.Raw, &reqs)
	if len(reqs) != 2 || reqs[0]["instrument"] != "drums" || reqs[1]["instrument"] != "guitar" {
		t.Fatalf("expected requirements saved in order, got %+v", reqs)
	}
}

func TestInstrumentDedupe(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, _ := createTestJam(t, c, "Test Jam Instruments")

	// "Guitar" (capitalized) should dedupe against the already-seeded "guitar".
	dupe := c.do(http.MethodPost, "/api/jams/"+slug+"/instruments", map[string]string{"name": " Guitar "}, "")
	if dupe.Status != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", dupe.Status, dupe.Raw)
	}

	listResp := c.do(http.MethodGet, "/api/jams/"+slug+"/instruments", nil, "")
	var before []map[string]any
	c.decode(listResp.Raw, &before)
	guitarCount := 0
	for _, i := range before {
		if i["name"] == "guitar" {
			guitarCount++
		}
	}
	if guitarCount != 1 {
		t.Fatalf("expected exactly one 'guitar' entry after a case/whitespace dupe, got %d", guitarCount)
	}

	theremin := c.do(http.MethodPost, "/api/jams/"+slug+"/instruments", map[string]string{"name": "theremin"}, "")
	if theremin.Status != http.StatusCreated || theremin.Body["name"] != "theremin" {
		t.Fatalf("expected a new instrument to be created, got %d: %s", theremin.Status, theremin.Raw)
	}
}

func TestRoundLifecycle(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Rounds")

	c.do(http.MethodPut, "/api/jams/"+slug+"/requirements", map[string]any{
		"requirements": []map[string]any{{"instrument": "drums", "minCount": 1, "maxCount": 1}},
	}, ownerToken)
	c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{
		"name": "Drummer", "instruments": []string{"drums"},
	}, "")

	gen := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/generate-schedule", map[string]any{"numRounds": 2}, ownerToken)
	if gen.Status != http.StatusCreated {
		t.Fatalf("expected 201 generating a schedule, got %d: %s", gen.Status, gen.Raw)
	}
	var rounds []map[string]any
	c.decode(gen.Raw, &rounds)
	if len(rounds) != 2 {
		t.Fatalf("expected 2 rounds in the schedule, got %d", len(rounds))
	}
	for _, rd := range rounds {
		if rd["status"] != "upcoming" {
			t.Fatalf("expected every freshly generated round to be upcoming, got %v", rd["status"])
		}
	}

	// Generating a second schedule on top of an existing one is rejected.
	again := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/generate-schedule", map[string]any{}, ownerToken)
	if again.Status != http.StatusConflict {
		t.Fatalf("expected 409 generating a schedule when one already exists, got %d", again.Status)
	}

	firstRoundID, _ := rounds[0]["id"].(string)

	start := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/start", nil, ownerToken)
	if start.Status != http.StatusOK || start.Body["status"] != "current" {
		t.Fatalf("expected starting to make round 1 current, got %d: %v", start.Status, start.Body["status"])
	}
	if start.Body["id"] != firstRoundID {
		t.Fatalf("expected round 1 (lowest round number) to be the one started, got %v", start.Body["id"])
	}
	if start.Body["startedAt"] == nil {
		t.Fatalf("expected startedAt to be set once a round goes current")
	}

	// Can't start another round while one is already current.
	startAgain := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/start", nil, ownerToken)
	if startAgain.Status != http.StatusConflict {
		t.Fatalf("expected 409 starting a round while one is already current, got %d", startAgain.Status)
	}

	end := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/end", nil, ownerToken)
	if end.Status != http.StatusOK {
		t.Fatalf("expected 200 ending the current round, got %d: %s", end.Status, end.Raw)
	}

	// Nothing's current anymore — ending again is rejected.
	endAgain := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/end", nil, ownerToken)
	if endAgain.Status != http.StatusNotFound {
		t.Fatalf("expected 404 ending when nothing is current, got %d", endAgain.Status)
	}

	// Round 2 is next in line now.
	startSecond := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/start", nil, ownerToken)
	if startSecond.Status != http.StatusOK || startSecond.Body["id"] == firstRoundID {
		t.Fatalf("expected round 2 to start next, got %d: %v", startSecond.Status, startSecond.Body["id"])
	}
}

func TestManualScheduleAndSlotUpdate(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Manual")

	c.do(http.MethodPut, "/api/jams/"+slug+"/requirements", map[string]any{
		"requirements": []map[string]any{{"instrument": "bass", "minCount": 1, "maxCount": 1}},
	}, ownerToken)
	// Pin round size to exactly 1 so the default flex-fill floor
	// doesn't pad this round with extra open seats — this test is
	// specifically about a single structured slot.
	c.do(http.MethodPut, "/api/jams/"+slug+"/round-limits", map[string]any{"minMembers": 1, "maxMembers": 1}, ownerToken)
	addResp := c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{
		"name": "Bassist", "instruments": []string{"bass"},
	}, "")
	musicianID, _ := addResp.Body["id"].(string)

	manual := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/create-manual-schedule", map[string]any{"numRounds": 1}, ownerToken)
	if manual.Status != http.StatusCreated {
		t.Fatalf("expected 201 creating a manual schedule, got %d: %s", manual.Status, manual.Raw)
	}
	var rounds []map[string]any
	c.decode(manual.Raw, &rounds)
	if len(rounds) != 1 {
		t.Fatalf("expected 1 round, got %d", len(rounds))
	}
	roundID, _ := rounds[0]["id"].(string)
	slots, _ := rounds[0]["slots"].([]any)
	if len(slots) != 1 {
		t.Fatalf("expected 1 slot shaped from requirements, got %d", len(slots))
	}
	slot := slots[0].(map[string]any)
	if slot["musicianId"] != nil {
		t.Fatalf("expected a manual schedule to start fully unassigned, got %v", slot["musicianId"])
	}
	slotID, _ := slot["id"].(string)

	upd := c.do(http.MethodPut, "/api/jams/"+slug+"/rounds/"+roundID+"/slots/"+slotID, map[string]any{
		"musicianId": musicianID,
	}, ownerToken)
	if upd.Status != http.StatusOK {
		t.Fatalf("expected 200 assigning a slot, got %d: %s", upd.Status, upd.Raw)
	}
	updatedSlots, _ := upd.Body["slots"].([]any)
	if updatedSlots[0].(map[string]any)["musicianId"] != musicianID {
		t.Fatalf("expected the slot to now point at the assigned musician")
	}
}

func TestDropoutBackfillsUpcomingRounds(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Backfill")

	c.do(http.MethodPut, "/api/jams/"+slug+"/requirements", map[string]any{
		"requirements": []map[string]any{{"instrument": "guitar", "minCount": 1, "maxCount": 1}},
	}, ownerToken)

	leaving := c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{
		"name": "Leaving", "instruments": []string{"guitar"},
	}, "")
	leavingID, _ := leaving.Body["id"].(string)
	backup := c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{
		"name": "Backup", "instruments": []string{"guitar"},
	}, "")
	backupID, _ := backup.Body["id"].(string)

	manual := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/create-manual-schedule", map[string]any{"numRounds": 1}, ownerToken)
	var rounds []map[string]any
	c.decode(manual.Raw, &rounds)
	roundID, _ := rounds[0]["id"].(string)
	slots, _ := rounds[0]["slots"].([]any)
	slotID, _ := slots[0].(map[string]any)["id"].(string)

	// Assign the slot to the musician who's about to drop out.
	assigned := c.do(http.MethodPut, "/api/jams/"+slug+"/rounds/"+roundID+"/slots/"+slotID, map[string]any{
		"musicianId": leavingID,
	}, ownerToken)
	if assigned.Status != http.StatusOK {
		t.Fatalf("expected 200 assigning the slot, got %d: %s", assigned.Status, assigned.Raw)
	}

	drop := c.do(http.MethodDelete, "/api/jams/"+slug+"/musicians/"+leavingID, nil, ownerToken)
	if drop.Status != http.StatusNoContent {
		t.Fatalf("expected 204 dropping the musician, got %d: %s", drop.Status, drop.Raw)
	}

	after := c.do(http.MethodGet, "/api/jams/"+slug+"/rounds", nil, "")
	var afterRounds []map[string]any
	c.decode(after.Raw, &afterRounds)
	afterSlots, _ := afterRounds[0]["slots"].([]any)
	gotMusicianID := afterSlots[0].(map[string]any)["musicianId"]
	if gotMusicianID != backupID {
		t.Fatalf("expected the backup guitarist to backfill the vacated slot, got %v", gotMusicianID)
	}
}

func TestDropoutLeavesGapWhenNoReplacementAvailable(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Backfill Gap")

	c.do(http.MethodPut, "/api/jams/"+slug+"/requirements", map[string]any{
		"requirements": []map[string]any{{"instrument": "drums", "minCount": 1, "maxCount": 1}},
	}, ownerToken)
	only := c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{
		"name": "Only Drummer", "instruments": []string{"drums"},
	}, "")
	onlyID, _ := only.Body["id"].(string)

	manual := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/create-manual-schedule", map[string]any{"numRounds": 1}, ownerToken)
	var rounds []map[string]any
	c.decode(manual.Raw, &rounds)
	roundID, _ := rounds[0]["id"].(string)
	slots, _ := rounds[0]["slots"].([]any)
	slotID, _ := slots[0].(map[string]any)["id"].(string)

	c.do(http.MethodPut, "/api/jams/"+slug+"/rounds/"+roundID+"/slots/"+slotID, map[string]any{"musicianId": onlyID}, ownerToken)

	drop := c.do(http.MethodDelete, "/api/jams/"+slug+"/musicians/"+onlyID, nil, ownerToken)
	if drop.Status != http.StatusNoContent {
		t.Fatalf("expected 204 dropping the only drummer, got %d", drop.Status)
	}

	after := c.do(http.MethodGet, "/api/jams/"+slug+"/rounds", nil, "")
	var afterRounds []map[string]any
	c.decode(after.Raw, &afterRounds)
	afterSlots, _ := afterRounds[0]["slots"].([]any)
	if afterSlots[0].(map[string]any)["musicianId"] != nil {
		t.Fatalf("expected the slot to be left open with no replacement available, got %v", afterSlots[0])
	}
}

func TestRoundLimitsValidation(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Limits Validation")

	bothSet := c.do(http.MethodPut, "/api/jams/"+slug+"/round-limits", map[string]any{
		"maxRounds": 3, "endAt": "2030-01-01T00:00:00Z",
	}, ownerToken)
	if bothSet.Status != http.StatusBadRequest {
		t.Fatalf("expected 400 setting both maxRounds and endAt, got %d: %s", bothSet.Status, bothSet.Raw)
	}

	badRange := c.do(http.MethodPut, "/api/jams/"+slug+"/round-limits", map[string]any{
		"minMembers": 5, "maxMembers": 2,
	}, ownerToken)
	if badRange.Status != http.StatusBadRequest {
		t.Fatalf("expected 400 for maxMembers < minMembers, got %d", badRange.Status)
	}

	badMaxRounds := c.do(http.MethodPut, "/api/jams/"+slug+"/round-limits", map[string]any{"maxRounds": 0}, ownerToken)
	if badMaxRounds.Status != http.StatusBadRequest {
		t.Fatalf("expected 400 for maxRounds <= 0, got %d", badMaxRounds.Status)
	}

	good := c.do(http.MethodPut, "/api/jams/"+slug+"/round-limits", map[string]any{
		"minMembers": 1, "maxMembers": 3, "maxRounds": 2,
	}, ownerToken)
	if good.Status != http.StatusOK {
		t.Fatalf("expected 200 for a valid round-limits update, got %d: %s", good.Status, good.Raw)
	}
	if good.Body["maxRounds"] != float64(2) {
		t.Fatalf("expected maxRounds=2 to be saved, got %v", good.Body["maxRounds"])
	}
}

func TestMaxRoundsEnforcedAtStart(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Max Rounds")

	c.do(http.MethodPut, "/api/jams/"+slug+"/requirements", map[string]any{
		"requirements": []map[string]any{{"instrument": "drums", "minCount": 1, "maxCount": 1}},
	}, ownerToken)
	c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{
		"name": "Drummer", "instruments": []string{"drums"},
	}, "")

	// Generate 2 rounds first, then tighten maxRounds to 1 afterward —
	// a schedule can outlive a later decision to cap how far the jam
	// actually goes, and Start Round (not generation) is the real
	// backstop for that.
	gen := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/generate-schedule", map[string]any{"numRounds": 2}, ownerToken)
	if gen.Status != http.StatusCreated {
		t.Fatalf("expected 201 generating a schedule, got %d: %s", gen.Status, gen.Raw)
	}
	c.do(http.MethodPut, "/api/jams/"+slug+"/round-limits", map[string]any{"maxRounds": 1}, ownerToken)

	start1 := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/start", nil, ownerToken)
	if start1.Status != http.StatusOK {
		t.Fatalf("expected round 1 to start fine (within maxRounds=1), got %d: %s", start1.Status, start1.Raw)
	}
	c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/end", nil, ownerToken)

	start2 := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/start", nil, ownerToken)
	if start2.Status != http.StatusConflict {
		t.Fatalf("expected 409 starting round 2 past maxRounds=1, got %d: %s", start2.Status, start2.Raw)
	}
}

func TestEndAtEnforcedAtStart(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam End At")

	c.do(http.MethodPut, "/api/jams/"+slug+"/requirements", map[string]any{
		"requirements": []map[string]any{{"instrument": "drums", "minCount": 1, "maxCount": 1}},
	}, ownerToken)
	c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{
		"name": "Drummer", "instruments": []string{"drums"},
	}, "")
	c.do(http.MethodPut, "/api/jams/"+slug+"/round-limits", map[string]any{"endAt": "2000-01-01T00:00:00Z"}, ownerToken)
	c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/generate-schedule", map[string]any{"numRounds": 1}, ownerToken)

	start := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/start", nil, ownerToken)
	if start.Status != http.StatusConflict {
		t.Fatalf("expected 409 starting a round past a long-elapsed endAt, got %d: %s", start.Status, start.Raw)
	}
}

func TestHeadcountLimitsAppliedToGeneratedSchedule(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Headcount")

	c.do(http.MethodPut, "/api/jams/"+slug+"/requirements", map[string]any{
		"requirements": []map[string]any{
			{"instrument": "drums", "minCount": 1, "maxCount": 1},
			{"instrument": "guitar", "minCount": 0, "maxCount": 4},
		},
	}, ownerToken)
	c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{"name": "Drummer", "instruments": []string{"drums"}}, "")
	for _, name := range []string{"G1", "G2", "G3", "G4"} {
		c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{"name": name, "instruments": []string{"guitar"}}, "")
	}
	// Pin min and max to the same value so every round lands on exactly
	// 2 — plenty of guitarists are available to top up with if the
	// random per-requirement pick comes in low, and to trim down from
	// if it comes in high.
	c.do(http.MethodPut, "/api/jams/"+slug+"/round-limits", map[string]any{"minMembers": 2, "maxMembers": 2}, ownerToken)

	gen := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/generate-schedule", map[string]any{"numRounds": 5}, ownerToken)
	if gen.Status != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", gen.Status, gen.Raw)
	}
	var rounds []map[string]any
	c.decode(gen.Raw, &rounds)
	for _, rd := range rounds {
		slots, _ := rd["slots"].([]any)
		filled := 0
		for _, sl := range slots {
			if sl.(map[string]any)["musicianId"] != nil {
				filled++
			}
		}
		if filled != 2 {
			t.Fatalf("expected exactly 2 filled slots per round pinned to min=max=2, got %d in round %v", filled, rd["roundNumber"])
		}
	}
}

func TestRequireOwnerTokenOnMutatingRoutes(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, _ := createTestJam(t, c, "Test Jam Auth")

	cases := []struct {
		method, path string
	}{
		{http.MethodPut, "/api/jams/" + slug + "/requirements"},
		{http.MethodPost, "/api/jams/" + slug + "/rounds/generate-schedule"},
		{http.MethodPost, "/api/jams/" + slug + "/rounds/create-manual-schedule"},
		{http.MethodPost, "/api/jams/" + slug + "/start"},
		{http.MethodPut, "/api/jams/" + slug + "/round-duration"},
		{http.MethodPut, "/api/jams/" + slug + "/round-limits"},
	}
	for _, tc := range cases {
		resp := c.do(tc.method, tc.path, map[string]any{"requirements": []any{}, "autoAssign": true}, "")
		if resp.Status != http.StatusForbidden {
			t.Fatalf("%s %s: expected 403 without an owner token, got %d", tc.method, tc.path, resp.Status)
		}
		wrong := c.do(tc.method, tc.path, map[string]any{"requirements": []any{}, "autoAssign": true}, "wrong-token")
		if wrong.Status != http.StatusForbidden {
			t.Fatalf("%s %s: expected 403 with a wrong owner token, got %d", tc.method, tc.path, wrong.Status)
		}
	}
}

func TestVapidEndpointDisabledWithoutKeys(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)

	resp := c.do(http.MethodGet, "/api/push/vapid-public-key", nil, "")
	if resp.Status != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 when no VAPID keys are configured, got %d", resp.Status)
	}
}

func TestStartJam(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Start")

	resp := c.do(http.MethodPost, "/api/jams/"+slug+"/start", map[string]any{"autoAssign": false}, ownerToken)
	if resp.Status != http.StatusOK {
		t.Fatalf("expected 200 starting the jam, got %d: %s", resp.Status, resp.Raw)
	}
	if resp.Body["status"] != "active" {
		t.Fatalf("expected jam status to be active, got %v", resp.Body["status"])
	}
	if resp.Body["autoAssign"] != false {
		t.Fatalf("expected autoAssign to be false as requested, got %v", resp.Body["autoAssign"])
	}
}

func TestStartJamBootstrapsScheduleWhenAutoAssign(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Bootstrap Auto")

	c.do(http.MethodPut, "/api/jams/"+slug+"/requirements", map[string]any{
		"requirements": []map[string]any{{"instrument": "drums", "minCount": 1, "maxCount": 1}},
	}, ownerToken)
	c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{"name": "Drummer", "instruments": []string{"drums"}}, "")

	start := c.do(http.MethodPost, "/api/jams/"+slug+"/start", map[string]any{"autoAssign": true}, ownerToken)
	if start.Status != http.StatusOK {
		t.Fatalf("expected 200 starting the jam, got %d: %s", start.Status, start.Raw)
	}

	// No maxRounds set — open-ended jam, should bootstrap with the
	// 2-round head start (infiniteModeHeadStart), not zero rounds
	// waiting on a manual "build the lineup" click.
	listResp := c.do(http.MethodGet, "/api/jams/"+slug+"/rounds", nil, "")
	var rounds []map[string]any
	c.decode(listResp.Raw, &rounds)
	if len(rounds) != 2 {
		t.Fatalf("expected starting the jam to bootstrap a 2-round head start, got %d rounds", len(rounds))
	}
	for _, rd := range rounds {
		slots, _ := rd["slots"].([]any)
		if slots[0].(map[string]any)["musicianId"] == nil {
			t.Fatalf("expected auto-assign to actually fill the bootstrapped rounds, got an empty slot: %v", rd)
		}
	}
}

func TestStartJamBootstrapsEmptyScheduleWhenManual(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Bootstrap Manual")

	c.do(http.MethodPut, "/api/jams/"+slug+"/requirements", map[string]any{
		"requirements": []map[string]any{{"instrument": "drums", "minCount": 1, "maxCount": 1}},
	}, ownerToken)
	c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{"name": "Drummer", "instruments": []string{"drums"}}, "")

	c.do(http.MethodPost, "/api/jams/"+slug+"/start", map[string]any{"autoAssign": false}, ownerToken)

	listResp := c.do(http.MethodGet, "/api/jams/"+slug+"/rounds", nil, "")
	var rounds []map[string]any
	c.decode(listResp.Raw, &rounds)
	if len(rounds) != 2 {
		t.Fatalf("expected a 2-round head start for manual mode too, got %d rounds", len(rounds))
	}
	slots, _ := rounds[0]["slots"].([]any)
	if slots[0].(map[string]any)["musicianId"] != nil {
		t.Fatalf("expected manual mode's bootstrapped rounds to start unassigned, got %v", slots[0])
	}
}

func TestStartJamBootstrapsFlexOnlyScheduleWithoutRequirements(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Bootstrap No Reqs")

	for _, name := range []string{"A", "B", "C", "D", "E"} {
		c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{"name": name}, "")
	}

	start := c.do(http.MethodPost, "/api/jams/"+slug+"/start", map[string]any{"autoAssign": true}, ownerToken)
	if start.Status != http.StatusOK {
		t.Fatalf("expected 200 starting the jam even with no requirements set, got %d", start.Status)
	}

	listResp := c.do(http.MethodGet, "/api/jams/"+slug+"/rounds", nil, "")
	var rounds []map[string]any
	c.decode(listResp.Raw, &rounds)
	// Role requirements are entirely optional now — bootstrap still
	// fires (2-round head start), filled purely from flex slots.
	if len(rounds) != 2 {
		t.Fatalf("expected bootstrap to fire even with zero requirements, got %d rounds", len(rounds))
	}
	for _, rd := range rounds {
		slots, _ := rd["slots"].([]any)
		filled := 0
		for _, sl := range slots {
			slot := sl.(map[string]any)
			if slot["instrument"] != "" {
				t.Fatalf("expected every slot to be a flex slot with zero requirements, got %v", slot)
			}
			if slot["musicianId"] != nil {
				filled++
			}
		}
		if filled != 4 {
			t.Fatalf("expected the default quartet floor filled from a pool of 5, got %d", filled)
		}
	}
}

func TestStartJamBootstrapsFlexPlaceholdersWithoutRequirementsOrMusicians(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Bootstrap No Reqs No Musicians")

	start := c.do(http.MethodPost, "/api/jams/"+slug+"/start", map[string]any{"autoAssign": true}, ownerToken)
	if start.Status != http.StatusOK {
		t.Fatalf("expected 200 starting the jam with no requirements and no musicians, got %d", start.Status)
	}

	listResp := c.do(http.MethodGet, "/api/jams/"+slug+"/rounds", nil, "")
	var rounds []map[string]any
	c.decode(listResp.Raw, &rounds)
	if len(rounds) != 2 {
		t.Fatalf("expected a schedule shape to still bootstrap with nobody signed up yet, got %d rounds", len(rounds))
	}
	slots, _ := rounds[0]["slots"].([]any)
	if len(slots) != 4 {
		t.Fatalf("expected 4 unfilled flex placeholders per round, got %d", len(slots))
	}
	for _, sl := range slots {
		if sl.(map[string]any)["musicianId"] != nil {
			t.Fatalf("expected every placeholder to be unassigned with nobody signed up, got %v", sl)
		}
	}
}

func TestGenerateScheduleWithZeroRequirementsNoLongerErrors(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Zero Reqs Generate")

	for _, name := range []string{"A", "B", "C"} {
		c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{"name": name}, "")
	}

	gen := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/generate-schedule", map[string]any{"numRounds": 1}, ownerToken)
	if gen.Status != http.StatusCreated {
		t.Fatalf("expected 201 generating a schedule with zero requirements, got %d: %s", gen.Status, gen.Raw)
	}
	var rounds []map[string]any
	c.decode(gen.Raw, &rounds)
	slots, _ := rounds[0]["slots"].([]any)
	filled := 0
	for _, sl := range slots {
		slot := sl.(map[string]any)
		if slot["instrument"] != "" {
			t.Fatalf("expected every slot to be a flex slot, got %v", slot)
		}
		if slot["musicianId"] != nil {
			filled++
		}
	}
	if filled != 3 {
		t.Fatalf("expected all 3 signed-up musicians filled via flex, got %d", filled)
	}
}

func TestManualScheduleWithZeroRequirementsProducesFlexPlaceholders(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Zero Reqs Manual")

	addResp := c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{"name": "Anyone"}, "")
	musicianID, _ := addResp.Body["id"].(string)

	manual := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/create-manual-schedule", map[string]any{"numRounds": 1}, ownerToken)
	if manual.Status != http.StatusCreated {
		t.Fatalf("expected 201 creating a manual schedule with zero requirements, got %d: %s", manual.Status, manual.Raw)
	}
	var rounds []map[string]any
	c.decode(manual.Raw, &rounds)
	roundID, _ := rounds[0]["id"].(string)
	slots, _ := rounds[0]["slots"].([]any)
	if len(slots) != 4 {
		t.Fatalf("expected 4 unfilled flex placeholders, got %d", len(slots))
	}
	slotID, _ := slots[0].(map[string]any)["id"].(string)

	upd := c.do(http.MethodPut, "/api/jams/"+slug+"/rounds/"+roundID+"/slots/"+slotID, map[string]any{
		"musicianId": musicianID,
	}, ownerToken)
	if upd.Status != http.StatusOK {
		t.Fatalf("expected 200 manually assigning a flex slot, got %d: %s", upd.Status, upd.Raw)
	}
}

func TestFlexSlotBackfillsOnDropoutFromWholePool(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Flex Backfill")
	// Pin round size to 1 so the only flex slot is the one we assign.
	c.do(http.MethodPut, "/api/jams/"+slug+"/round-limits", map[string]any{"minMembers": 1, "maxMembers": 1}, ownerToken)

	leaving := c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{"name": "Leaving", "instruments": []string{"drums"}}, "")
	leavingID, _ := leaving.Body["id"].(string)
	backup := c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{"name": "Backup", "instruments": []string{"kazoo"}}, "")
	backupID, _ := backup.Body["id"].(string)

	manual := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/create-manual-schedule", map[string]any{"numRounds": 1}, ownerToken)
	var rounds []map[string]any
	c.decode(manual.Raw, &rounds)
	roundID, _ := rounds[0]["id"].(string)
	slots, _ := rounds[0]["slots"].([]any)
	slotID, _ := slots[0].(map[string]any)["id"].(string)

	c.do(http.MethodPut, "/api/jams/"+slug+"/rounds/"+roundID+"/slots/"+slotID, map[string]any{"musicianId": leavingID}, ownerToken)

	drop := c.do(http.MethodDelete, "/api/jams/"+slug+"/musicians/"+leavingID, nil, ownerToken)
	if drop.Status != http.StatusNoContent {
		t.Fatalf("expected 204 dropping the musician, got %d: %s", drop.Status, drop.Raw)
	}

	after := c.do(http.MethodGet, "/api/jams/"+slug+"/rounds", nil, "")
	var afterRounds []map[string]any
	c.decode(after.Raw, &afterRounds)
	afterSlots, _ := afterRounds[0]["slots"].([]any)
	gotMusicianID := afterSlots[0].(map[string]any)["musicianId"]
	if gotMusicianID != backupID {
		t.Fatalf("expected the flex slot to backfill from the whole pool regardless of instrument, got %v", gotMusicianID)
	}
}

func TestOpenEndedJamKeepsOneRoundAheadWhileStarting(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Open Ended Ahead")

	c.do(http.MethodPut, "/api/jams/"+slug+"/requirements", map[string]any{
		"requirements": []map[string]any{{"instrument": "drums", "minCount": 1, "maxCount": 1}},
	}, ownerToken)
	c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{"name": "Drummer", "instruments": []string{"drums"}}, "")
	c.do(http.MethodPost, "/api/jams/"+slug+"/start", map[string]any{"autoAssign": true}, ownerToken)
	// Bootstrapped with exactly 2 rounds (no maxRounds set — open-ended).

	start1 := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/start", nil, ownerToken)
	if start1.Status != http.StatusOK {
		t.Fatalf("expected 200 starting round 1, got %d: %s", start1.Status, start1.Raw)
	}
	c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/end", nil, ownerToken)

	// Starting round 2 leaves nothing queued after it (the 2-round head
	// start is exhausted) — this is exactly the "keep one ahead" case:
	// round 3 should get generated as a side effect of starting round 2.
	start2 := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/start", nil, ownerToken)
	if start2.Status != http.StatusOK {
		t.Fatalf("expected 200 starting round 2, got %d: %s", start2.Status, start2.Raw)
	}

	listResp := c.do(http.MethodGet, "/api/jams/"+slug+"/rounds", nil, "")
	var rounds []map[string]any
	c.decode(listResp.Raw, &rounds)
	if len(rounds) != 3 {
		t.Fatalf("expected round 3 to have been auto-generated once round 2 started with nothing queued after it, got %d rounds", len(rounds))
	}
	var round3 map[string]any
	for _, rd := range rounds {
		if rd["roundNumber"] == float64(3) {
			round3 = rd
		}
	}
	if round3 == nil {
		t.Fatalf("expected a round 3 among %v", rounds)
	}
	if round3["status"] != "upcoming" {
		t.Fatalf("expected the auto-generated round 3 to be upcoming, got %v", round3["status"])
	}
}

func TestFixedRoundCountJamDoesNotExtend(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, ownerToken := createTestJam(t, c, "Test Jam Fixed No Extend")

	c.do(http.MethodPut, "/api/jams/"+slug+"/requirements", map[string]any{
		"requirements": []map[string]any{{"instrument": "drums", "minCount": 1, "maxCount": 1}},
	}, ownerToken)
	c.do(http.MethodPost, "/api/jams/"+slug+"/musicians", map[string]any{"name": "Drummer", "instruments": []string{"drums"}}, "")
	c.do(http.MethodPut, "/api/jams/"+slug+"/round-limits", map[string]any{"maxRounds": 1}, ownerToken)
	c.do(http.MethodPost, "/api/jams/"+slug+"/start", map[string]any{"autoAssign": true}, ownerToken)

	listResp := c.do(http.MethodGet, "/api/jams/"+slug+"/rounds", nil, "")
	var rounds []map[string]any
	c.decode(listResp.Raw, &rounds)
	if len(rounds) != 1 {
		t.Fatalf("expected exactly 1 bootstrapped round for a maxRounds=1 jam, got %d", len(rounds))
	}

	c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/start", nil, ownerToken)

	listResp2 := c.do(http.MethodGet, "/api/jams/"+slug+"/rounds", nil, "")
	var roundsAfter []map[string]any
	c.decode(listResp2.Raw, &roundsAfter)
	if len(roundsAfter) != 1 {
		t.Fatalf("expected a fixed-round-count jam to never auto-extend, got %d rounds after starting", len(roundsAfter))
	}
}
