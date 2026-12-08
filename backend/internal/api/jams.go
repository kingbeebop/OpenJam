package api

import (
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"regexp"
	"strings"

	"openjam/internal/models"
)

type createJamRequest struct {
	Name string `json:"name"`
}

type createJamResponse struct {
	Jam        models.Jam `json:"jam"`
	OwnerToken string     `json:"ownerToken"`
}

var slugSanitizer = regexp.MustCompile(`[^a-z0-9]+`)

func slugify(name string) string {
	slug := strings.ToLower(strings.TrimSpace(name))
	slug = slugSanitizer.ReplaceAllString(slug, "-")
	slug = strings.Trim(slug, "-")
	if slug == "" {
		slug = "jam"
	}
	return slug
}

func randomToken(nBytes int) (string, error) {
	buf := make([]byte, nBytes)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

func (s *Server) handleCreateJam(w http.ResponseWriter, r *http.Request) {
	var req createJamRequest
	if err := decodeJSON(r, &req); err != nil || strings.TrimSpace(req.Name) == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}

	ownerToken, err := randomToken(24)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to generate owner token")
		return
	}

	base := slugify(req.Name)
	slug := base

	var jam models.Jam
	// Slugs must be unique; if there's a collision, append a short random
	// suffix and retry a few times before giving up.
	for attempt := 0; attempt < 5; attempt++ {
		err = s.DB.QueryRow(r.Context(), `
			INSERT INTO jams (name, slug, owner_token)
			VALUES ($1, $2, $3)
			RETURNING id, name, slug, owner_token, status, auto_assign, round_duration_seconds, created_at
		`, req.Name, slug, ownerToken).Scan(
			&jam.ID, &jam.Name, &jam.Slug, &jam.OwnerToken, &jam.Status, &jam.AutoAssign, &jam.RoundDurationSeconds, &jam.CreatedAt,
		)

		if err == nil {
			if err := s.seedDefaultInstruments(r.Context(), jam.ID); err != nil {
				writeError(w, http.StatusInternalServerError, "failed to seed instrument catalog")
				return
			}
			writeJSON(w, http.StatusCreated, createJamResponse{Jam: jam, OwnerToken: ownerToken})
			return
		}

		if !isUniqueViolation(err) {
			writeError(w, http.StatusInternalServerError, "failed to create jam")
			return
		}

		suffix, genErr := randomToken(3)
		if genErr != nil {
			writeError(w, http.StatusInternalServerError, "failed to create jam")
			return
		}
		slug = base + "-" + suffix
	}

	writeError(w, http.StatusInternalServerError, "failed to allocate a unique slug")
}

func (s *Server) handleGetJam(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)

	detail := models.JamDetail{Jam: *jam}

	musicians, err := s.fetchMusicians(r.Context(), jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load musicians")
		return
	}
	detail.Musicians = musicians

	requirements, err := s.fetchRequirements(r.Context(), jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load requirements")
		return
	}
	detail.Requirements = requirements

	instruments, err := s.fetchInstruments(r.Context(), jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load instruments")
		return
	}
	detail.Instruments = instruments

	current, next, err := s.fetchCurrentAndNextRound(r.Context(), jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load rounds")
		return
	}
	detail.CurrentRound = current
	detail.NextRound = next

	// Never leak the owner token in a public payload.
	detail.Jam.OwnerToken = ""

	writeJSON(w, http.StatusOK, detail)
}

type startJamRequest struct {
	AutoAssign bool `json:"autoAssign"`
}

// handleStartJam flips a jam from "registration" to "active" and locks in
// how rounds get built from here on: auto-generated lineups, or
// hand-picked from the pool. (It's a one-way switch in this version —
// there's no "reopen registration" endpoint.)
func (s *Server) handleStartJam(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)

	var req startJamRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	err := s.DB.QueryRow(r.Context(), `
		UPDATE jams
		SET status = 'active', auto_assign = $1
		WHERE id = $2
		RETURNING id, name, slug, owner_token, status, auto_assign, round_duration_seconds, created_at
	`, req.AutoAssign, jam.ID).Scan(
		&jam.ID, &jam.Name, &jam.Slug, &jam.OwnerToken, &jam.Status, &jam.AutoAssign, &jam.RoundDurationSeconds, &jam.CreatedAt,
	)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to start jam")
		return
	}

	jam.OwnerToken = ""
	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusOK, jam)
}

type updateRoundDurationRequest struct {
	Seconds *int `json:"seconds"`
}

// handleUpdateRoundDuration sets (or clears, with seconds: null) the
// jam's optional per-round time limit. Purely cosmetic server-side —
// nothing here ends a round automatically; it's the frontend's
// countdown (and its red/negative styling past zero) that cares.
func (s *Server) handleUpdateRoundDuration(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)

	var req updateRoundDurationRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.Seconds != nil && *req.Seconds <= 0 {
		writeError(w, http.StatusBadRequest, "seconds must be greater than 0 (or omit/null to clear it)")
		return
	}

	err := s.DB.QueryRow(r.Context(), `
		UPDATE jams SET round_duration_seconds = $1
		WHERE id = $2
		RETURNING id, name, slug, owner_token, status, auto_assign, round_duration_seconds, created_at
	`, req.Seconds, jam.ID).Scan(
		&jam.ID, &jam.Name, &jam.Slug, &jam.OwnerToken, &jam.Status, &jam.AutoAssign, &jam.RoundDurationSeconds, &jam.CreatedAt,
	)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update round duration")
		return
	}

	jam.OwnerToken = ""
	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusOK, jam)
}

func isUniqueViolation(err error) bool {
	return strings.Contains(err.Error(), "duplicate key value violates unique constraint")
}
