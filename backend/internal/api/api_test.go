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

	gen := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/generate", nil, ownerToken)
	if gen.Status != http.StatusCreated {
		t.Fatalf("expected 201 generating a round, got %d: %s", gen.Status, gen.Raw)
	}
	roundID, _ := gen.Body["id"].(string)
	if gen.Body["status"] != "upcoming" {
		t.Fatalf("expected a freshly generated round to be upcoming, got %v", gen.Body["status"])
	}

	advance := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/"+roundID+"/advance", nil, ownerToken)
	if advance.Status != http.StatusOK || advance.Body["status"] != "announced" {
		t.Fatalf("expected advance to announce the round, got %d: %v", advance.Status, advance.Body["status"])
	}

	progress := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds/"+roundID+"/progress", nil, ownerToken)
	if progress.Status != http.StatusOK || progress.Body["status"] != "current" {
		t.Fatalf("expected progress to make the round current, got %d: %v", progress.Status, progress.Body["status"])
	}
	if progress.Body["startedAt"] == nil {
		t.Fatalf("expected startedAt to be set once a round goes current")
	}

	del := c.do(http.MethodDelete, "/api/jams/"+slug+"/rounds/"+roundID, nil, ownerToken)
	if del.Status != http.StatusNotFound {
		t.Fatalf("expected deleting a current round to be rejected (only upcoming are deletable), got %d", del.Status)
	}
}

func TestManualRoundAndSlotUpdate(t *testing.T) {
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

	manual := c.do(http.MethodPost, "/api/jams/"+slug+"/rounds", nil, ownerToken)
	if manual.Status != http.StatusCreated {
		t.Fatalf("expected 201 creating a manual round, got %d: %s", manual.Status, manual.Raw)
	}
	roundID, _ := manual.Body["id"].(string)
	slots, _ := manual.Body["slots"].([]any)
	if len(slots) != 1 {
		t.Fatalf("expected 1 slot shaped from requirements, got %d", len(slots))
	}
	slot := slots[0].(map[string]any)
	if slot["musicianId"] != nil {
		t.Fatalf("expected a manual round to start fully unassigned, got %v", slot["musicianId"])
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

func TestRequireOwnerTokenOnMutatingRoutes(t *testing.T) {
	s := newTestServer(t)
	c := newTestClient(t, s)
	slug, _ := createTestJam(t, c, "Test Jam Auth")

	cases := []struct {
		method, path string
	}{
		{http.MethodPut, "/api/jams/" + slug + "/requirements"},
		{http.MethodPost, "/api/jams/" + slug + "/rounds/generate"},
		{http.MethodPost, "/api/jams/" + slug + "/rounds"},
		{http.MethodPost, "/api/jams/" + slug + "/start"},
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
