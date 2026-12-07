package api

import (
	"context"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"openjam/internal/models"
)

type musicianRequest struct {
	Name        string   `json:"name"`
	Instruments []string `json:"instruments"`
}

func (s *Server) fetchMusicians(ctx context.Context, jamID string) ([]models.Musician, error) {
	rows, err := s.DB.Query(ctx, `
		SELECT id, jam_id, name, instruments, created_at
		FROM musicians
		WHERE jam_id = $1
		ORDER BY created_at ASC
	`, jamID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	musicians := []models.Musician{}
	for rows.Next() {
		var m models.Musician
		if err := rows.Scan(&m.ID, &m.JamID, &m.Name, &m.Instruments, &m.CreatedAt); err != nil {
			return nil, err
		}
		musicians = append(musicians, m)
	}
	return musicians, rows.Err()
}

func cleanInstruments(raw []string) []string {
	cleaned := make([]string, 0, len(raw))
	seen := map[string]bool{}
	for _, inst := range raw {
		inst = strings.ToLower(strings.TrimSpace(inst))
		if inst == "" || seen[inst] {
			continue
		}
		seen[inst] = true
		cleaned = append(cleaned, inst)
	}
	return cleaned
}

func (s *Server) handleAddMusician(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)

	var req musicianRequest
	if err := decodeJSON(r, &req); err != nil || strings.TrimSpace(req.Name) == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}
	instruments := cleanInstruments(req.Instruments)

	var m models.Musician
	err := s.DB.QueryRow(r.Context(), `
		INSERT INTO musicians (jam_id, name, instruments)
		VALUES ($1, $2, $3)
		RETURNING id, jam_id, name, instruments, created_at
	`, jam.ID, strings.TrimSpace(req.Name), instruments).
		Scan(&m.ID, &m.JamID, &m.Name, &m.Instruments, &m.CreatedAt)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to add musician")
		return
	}

	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusCreated, m)
}

func (s *Server) handleUpdateMusician(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	musicianID := chi.URLParam(r, "musicianID")

	var req musicianRequest
	if err := decodeJSON(r, &req); err != nil || strings.TrimSpace(req.Name) == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}
	instruments := cleanInstruments(req.Instruments)

	var m models.Musician
	err := s.DB.QueryRow(r.Context(), `
		UPDATE musicians
		SET name = $1, instruments = $2
		WHERE id = $3 AND jam_id = $4
		RETURNING id, jam_id, name, instruments, created_at
	`, strings.TrimSpace(req.Name), instruments, musicianID, jam.ID).
		Scan(&m.ID, &m.JamID, &m.Name, &m.Instruments, &m.CreatedAt)
	if err == pgx.ErrNoRows {
		writeError(w, http.StatusNotFound, "musician not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update musician")
		return
	}

	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusOK, m)
}

func (s *Server) handleDeleteMusician(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	musicianID := chi.URLParam(r, "musicianID")

	tag, err := s.DB.Exec(r.Context(), `
		DELETE FROM musicians WHERE id = $1 AND jam_id = $2
	`, musicianID, jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete musician")
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, http.StatusNotFound, "musician not found")
		return
	}

	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusNoContent, nil)
}

// --- self-service: a musician managing their own entry via their own id ---

type MusicianSelfResponse struct {
	Musician    models.Musician `json:"musician"`
	JamName     string          `json:"jamName"`
	Status      string          `json:"status"` // "current" | "upcoming" | "unscheduled"
	RoundsUntil *int            `json:"roundsUntil"`
	Round       *models.Round   `json:"round"`
}

func (s *Server) fetchMusicianByID(ctx context.Context, jamID, musicianID string) (*models.Musician, error) {
	var m models.Musician
	err := s.DB.QueryRow(ctx, `
		SELECT id, jam_id, name, instruments, created_at
		FROM musicians
		WHERE id = $1 AND jam_id = $2
	`, musicianID, jamID).Scan(&m.ID, &m.JamID, &m.Name, &m.Instruments, &m.CreatedAt)
	if err != nil {
		return nil, err
	}
	return &m, nil
}

func (s *Server) handleGetMusicianSelf(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	musicianID := chi.URLParam(r, "musicianID")
	ctx := r.Context()

	musician, err := s.fetchMusicianByID(ctx, jam.ID, musicianID)
	if err == pgx.ErrNoRows {
		writeError(w, http.StatusNotFound, "musician not found — you may have been removed from this jam")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load your info")
		return
	}

	resp, err := s.musicianSelfResponse(ctx, jam, *musician)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load your queue position")
		return
	}

	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleUpdateMusicianSelf(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	musicianID := chi.URLParam(r, "musicianID")
	ctx := r.Context()

	var req musicianRequest
	if err := decodeJSON(r, &req); err != nil || strings.TrimSpace(req.Name) == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}
	instruments := cleanInstruments(req.Instruments)

	var m models.Musician
	err := s.DB.QueryRow(ctx, `
		UPDATE musicians
		SET name = $1, instruments = $2
		WHERE id = $3 AND jam_id = $4
		RETURNING id, jam_id, name, instruments, created_at
	`, strings.TrimSpace(req.Name), instruments, musicianID, jam.ID).
		Scan(&m.ID, &m.JamID, &m.Name, &m.Instruments, &m.CreatedAt)
	if err == pgx.ErrNoRows {
		writeError(w, http.StatusNotFound, "musician not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update your info")
		return
	}

	resp, err := s.musicianSelfResponse(ctx, jam, m)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load your queue position")
		return
	}

	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleDeleteMusicianSelf(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	musicianID := chi.URLParam(r, "musicianID")

	tag, err := s.DB.Exec(r.Context(), `
		DELETE FROM musicians WHERE id = $1 AND jam_id = $2
	`, musicianID, jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to drop you from the jam")
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, http.StatusNotFound, "musician not found")
		return
	}

	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusNoContent, nil)
}
