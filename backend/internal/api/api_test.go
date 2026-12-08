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
