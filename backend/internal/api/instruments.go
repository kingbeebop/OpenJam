package api

import (
	"context"
	"net/http"
	"strings"

	"openjam/internal/models"
)

// DefaultInstruments seeds every new jam's instrument catalog so there's
// something to pick from immediately. Anyone can add more during
// registration (see handleAddInstrument) — this just saves everyone from
// having to invent "guitar" from scratch every time.
var DefaultInstruments = []string{
	"vocals",
	"guitar",
	"bass",
	"drums",
	"keys",
	"saxophone",
	"trumpet",
	"trombone",
	"violin",
	"percussion",
	"harmonica",
	"dj/decks",
}

func (s *Server) seedDefaultInstruments(ctx context.Context, jamID string) error {
	for i, name := range DefaultInstruments {
		if _, err := s.DB.Exec(ctx, `
			INSERT INTO instruments (jam_id, name, sort_order)
			VALUES ($1, $2, $3)
			ON CONFLICT (jam_id, name) DO NOTHING
		`, jamID, name, i); err != nil {
			return err
		}
	}
	return nil
}

func (s *Server) fetchInstruments(ctx context.Context, jamID string) ([]models.Instrument, error) {
	rows, err := s.DB.Query(ctx, `
		SELECT id, jam_id, name, sort_order
		FROM instruments
		WHERE jam_id = $1
		ORDER BY sort_order ASC, name ASC
	`, jamID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	instruments := []models.Instrument{}
	for rows.Next() {
		var inst models.Instrument
		if err := rows.Scan(&inst.ID, &inst.JamID, &inst.Name, &inst.SortOrder); err != nil {
			return nil, err
		}
		instruments = append(instruments, inst)
	}
	return instruments, rows.Err()
}

func (s *Server) handleListInstruments(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	instruments, err := s.fetchInstruments(r.Context(), jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load instruments")
		return
	}
	writeJSON(w, http.StatusOK, instruments)
}

type addInstrumentRequest struct {
	Name string `json:"name"`
}

// handleAddInstrument adds a new instrument to the jam's catalog. It's
// intentionally public (not owner-only) — signing up is open, and someone
// showing up with a theremin shouldn't need the owner's permission to add
// "theremin" to the list. Names are normalized and deduped so this can't
// be used to create typo-variants of an instrument that already exists.
func (s *Server) handleAddInstrument(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	ctx := r.Context()

	var req addInstrumentRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	name := strings.ToLower(strings.TrimSpace(req.Name))
	if name == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}

	var nextSort int
	if err := s.DB.QueryRow(ctx, `
		SELECT COALESCE(MAX(sort_order), -1) + 1 FROM instruments WHERE jam_id = $1
	`, jam.ID).Scan(&nextSort); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to add instrument")
		return
	}

	if _, err := s.DB.Exec(ctx, `
		INSERT INTO instruments (jam_id, name, sort_order)
		VALUES ($1, $2, $3)
		ON CONFLICT (jam_id, name) DO NOTHING
	`, jam.ID, name, nextSort); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to add instrument")
		return
	}

	var inst models.Instrument
	err := s.DB.QueryRow(ctx, `
		SELECT id, jam_id, name, sort_order FROM instruments WHERE jam_id = $1 AND name = $2
	`, jam.ID, name).Scan(&inst.ID, &inst.JamID, &inst.Name, &inst.SortOrder)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load instrument")
		return
	}

	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusCreated, inst)
}
