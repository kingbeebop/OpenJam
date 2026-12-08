package api

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"

	"openjam/internal/db"
)

// newTestServer spins up a Server backed by a real Postgres (DATABASE_URL,
// provided by the postgres service container in CI) with migrations
// applied. Locally, without a reachable database, tests just skip rather
// than fail the whole suite.
func newTestServer(t *testing.T) *Server {
	t.Helper()
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		t.Skip("DATABASE_URL not set; skipping integration test")
	}

	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatalf("failed to connect to test database: %v", err)
	}
	if err := db.Migrate(context.Background(), pool); err != nil {
		t.Fatalf("failed to migrate test database: %v", err)
	}
	t.Cleanup(pool.Close)

	return &Server{DB: pool, Broker: NewBroker(), VAPIDSubscriber: "test@example.com"}
}

// testClient wraps an httptest server with a tiny JSON helper so test
// bodies read like the real frontend's lib/api.ts calls.
type testClient struct {
	t      *testing.T
	server *httptest.Server
}

func newTestClient(t *testing.T, s *Server) *testClient {
	t.Helper()
	srv := httptest.NewServer(NewRouter(s, []string{"*"}))
	t.Cleanup(srv.Close)
	return &testClient{t: t, server: srv}
}

type jsonResponse struct {
	Status int
	Body   map[string]any
	Raw    []byte
}

func (c *testClient) do(method, path string, body any, ownerToken string) jsonResponse {
	c.t.Helper()

	var reader io.Reader
	if body != nil {
		buf, err := json.Marshal(body)
		if err != nil {
			c.t.Fatalf("failed to marshal request body: %v", err)
		}
		reader = bytes.NewReader(buf)
	}

	req, err := http.NewRequest(method, c.server.URL+path, reader)
	if err != nil {
		c.t.Fatalf("failed to build request: %v", err)
	}
	req.Header.Set("Content-Type", "application/json")
	if ownerToken != "" {
		req.Header.Set("X-Owner-Token", ownerToken)
	}

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		c.t.Fatalf("request failed: %v", err)
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		c.t.Fatalf("failed to read response body: %v", err)
	}

	result := jsonResponse{Status: resp.StatusCode, Raw: raw}
	if len(raw) > 0 {
		// Some endpoints return a JSON array (e.g. list rounds) — callers
		// that need that shape use Raw/unmarshal themselves; Body only
		// holds the common object-shaped case for convenience.
		_ = json.Unmarshal(raw, &result.Body)
	}
	return result
}

func (c *testClient) decode(raw []byte, dst any) {
	c.t.Helper()
	if err := json.Unmarshal(raw, dst); err != nil {
		c.t.Fatalf("failed to decode response: %v (raw: %s)", err, raw)
	}
}

// createTestJam creates a jam via the real HTTP endpoint and returns its
// slug and owner token, the same bootstrap every other test needs.
func createTestJam(t *testing.T, c *testClient, name string) (slug, ownerToken string) {
	t.Helper()
	resp := c.do(http.MethodPost, "/api/jams", map[string]string{"name": name}, "")
	if resp.Status != http.StatusCreated {
		t.Fatalf("expected 201 creating jam, got %d: %s", resp.Status, resp.Raw)
	}
	jam, _ := resp.Body["jam"].(map[string]any)
	return jam["slug"].(string), resp.Body["ownerToken"].(string)
}
