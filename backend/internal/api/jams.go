package api

import (
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"openjam/internal/models"
)

// jamColumns/scanJamRow centralize the jam row shape so every INSERT
// ...RETURNING/UPDATE...RETURNING/SELECT that loads a full Jam stays in
// sync as columns get added — this is the fourth one; a mismatch here
// is a silent runtime Scan error, not a compile error.
const jamColumns = `id, name, slug, owner_token, status, auto_assign,
	round_duration_seconds, min_members_per_round, max_members_per_round,
	max_rounds, end_at, created_at`

func scanJamRow(row pgx.Row, jam *models.Jam) error {
	return row.Scan(
		&jam.ID, &jam.Name, &jam.Slug, &jam.OwnerToken, &jam.Status, &jam.AutoAssign,
		&jam.RoundDurationSeconds, &jam.MinMembersPerRound, &jam.MaxMembersPerRound,
		&jam.MaxRounds, &jam.EndAt, &jam.CreatedAt,
	)
}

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
		err = scanJamRow(s.DB.QueryRow(r.Context(), `
			INSERT INTO jams (name, slug, owner_token)
			VALUES ($1, $2, $3)
			RETURNING `+jamColumns, req.Name, slug, ownerToken), &jam)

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

	err := scanJamRow(s.DB.QueryRow(r.Context(), `
		UPDATE jams
		SET status = 'active', auto_assign = $1
		WHERE id = $2
		RETURNING `+jamColumns, req.AutoAssign, jam.ID), jam)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to start jam")
		return
	}

	s.bootstrapScheduleIfPossible(r.Context(), jam)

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

	err := scanJamRow(s.DB.QueryRow(r.Context(), `
		UPDATE jams SET round_duration_seconds = $1
		WHERE id = $2
		RETURNING `+jamColumns, req.Seconds, jam.ID), jam)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update round duration")
		return
	}

	jam.OwnerToken = ""
	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusOK, jam)
}

type updateRoundLimitsRequest struct {
	MinMembers *int       `json:"minMembers"`
	MaxMembers *int       `json:"maxMembers"`
	MaxRounds  *int       `json:"maxRounds"`
	EndAt      *time.Time `json:"endAt"`
}

// handleUpdateRoundLimits sets the jam's optional headcount band and
// its optional stop condition (a round count cap, or a wall-clock end
// time — never both). Like round duration, this is a full replace of
// all four fields each call, same pattern as requirements.
func (s *Server) handleUpdateRoundLimits(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)

	var req updateRoundLimitsRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.MinMembers != nil && *req.MinMembers < 0 {
		writeError(w, http.StatusBadRequest, "minMembers must be >= 0")
		return
	}
	if req.MaxMembers != nil && req.MinMembers != nil && *req.MaxMembers < *req.MinMembers {
		writeError(w, http.StatusBadRequest, "maxMembers must be >= minMembers")
		return
	}
	if req.MaxRounds != nil && *req.MaxRounds <= 0 {
		writeError(w, http.StatusBadRequest, "maxRounds must be greater than 0")
		return
	}
	if req.MaxRounds != nil && req.EndAt != nil {
		writeError(w, http.StatusBadRequest, "choose a max number of rounds or an end time, not both")
		return
	}

	err := scanJamRow(s.DB.QueryRow(r.Context(), `
		UPDATE jams
		SET min_members_per_round = $1, max_members_per_round = $2, max_rounds = $3, end_at = $4
		WHERE id = $5
		RETURNING `+jamColumns, req.MinMembers, req.MaxMembers, req.MaxRounds, req.EndAt, jam.ID), jam)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update round limits")
		return
	}

	jam.OwnerToken = ""
	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusOK, jam)
}

func isUniqueViolation(err error) bool {
	return strings.Contains(err.Error(), "duplicate key value violates unique constraint")
}
