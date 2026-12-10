package api

import (
	"context"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"openjam/internal/generator"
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

// affectedSlot is a round_slot that was filled by a musician who's
// about to be removed — captured before the delete, since the FK
// (ON DELETE SET NULL) clears musician_id with no record of who was
// there, and deleteMusicianAndBackfill needs to know which ones to try
// to refill.
type affectedSlot struct {
	roundID, slotID, instrument string
}

// deleteMusicianAndBackfill removes a musician and, for every upcoming
// round they were slotted into, tries to pull in a replacement who
// plays the same instrument and isn't already booked elsewhere in that
// round — same fairness rule as the generator (least-played first).
// Rounds that are current or already played are left untouched; a slot
// with no eligible replacement is simply left open, same as any other
// unfilled gap. Runs as one transaction so a failure partway through
// can't leave slots half-backfilled.
func (s *Server) deleteMusicianAndBackfill(ctx context.Context, jamID, musicianID string) (found bool, err error) {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer tx.Rollback(ctx)

	rows, err := tx.Query(ctx, `
		SELECT sl.round_id, sl.id, sl.instrument
		FROM round_slots sl
		JOIN rounds r ON r.id = sl.round_id
		WHERE r.jam_id = $1 AND r.status = 'upcoming' AND sl.musician_id = $2
	`, jamID, musicianID)
	if err != nil {
		return false, err
	}
	var affected []affectedSlot
	for rows.Next() {
		var sr affectedSlot
		if err := rows.Scan(&sr.roundID, &sr.slotID, &sr.instrument); err != nil {
			rows.Close()
			return false, err
		}
		affected = append(affected, sr)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return false, err
	}

	tag, err := tx.Exec(ctx, `DELETE FROM musicians WHERE id = $1 AND jam_id = $2`, musicianID, jamID)
	if err != nil {
		return false, err
	}
	if tag.RowsAffected() == 0 {
		return false, nil
	}

	// Per round, track who's already filling another slot there so a
	// replacement doesn't get double-booked into two roles at once.
	usedByRound := map[string]map[string]bool{}
	for _, sr := range affected {
		if usedByRound[sr.roundID] == nil {
			used := map[string]bool{}
			usedRows, err := tx.Query(ctx, `
				SELECT musician_id FROM round_slots WHERE round_id = $1 AND musician_id IS NOT NULL
			`, sr.roundID)
			if err != nil {
				return false, err
			}
			for usedRows.Next() {
				var id string
				if err := usedRows.Scan(&id); err != nil {
					usedRows.Close()
					return false, err
				}
				used[id] = true
			}
			usedRows.Close()
			if err := usedRows.Err(); err != nil {
				return false, err
			}
			usedByRound[sr.roundID] = used
		}

		var candidateRows pgx.Rows
		if sr.instrument == generator.FlexInstrument {
			// A flex slot isn't tied to any instrument, so every
			// musician in the jam is a candidate — "$2 = ANY(m.instruments)"
			// below can never match an empty string (no catalog
			// instrument is ever stored as "").
			candidateRows, err = tx.Query(ctx, `
				SELECT m.id, COALESCE((SELECT COUNT(*) FROM round_slots sl2 WHERE sl2.musician_id = m.id), 0) AS play_count
				FROM musicians m
				WHERE m.jam_id = $1
				ORDER BY play_count ASC
			`, jamID)
		} else {
			candidateRows, err = tx.Query(ctx, `
				SELECT m.id, COALESCE((SELECT COUNT(*) FROM round_slots sl2 WHERE sl2.musician_id = m.id), 0) AS play_count
				FROM musicians m
				WHERE m.jam_id = $1 AND $2 = ANY(m.instruments)
				ORDER BY play_count ASC
			`, jamID, sr.instrument)
		}
		if err != nil {
			return false, err
		}
		var replacementID string
		for candidateRows.Next() {
			var id string
			var playCount int
			if err := candidateRows.Scan(&id, &playCount); err != nil {
				candidateRows.Close()
				return false, err
			}
			if !usedByRound[sr.roundID][id] {
				replacementID = id
				break
			}
		}
		candidateRows.Close()
		if err := candidateRows.Err(); err != nil {
			return false, err
		}

		if replacementID == "" {
			continue // nobody eligible left — leave the gap, same as the generator would
		}
		if _, err := tx.Exec(ctx, `UPDATE round_slots SET musician_id = $1 WHERE id = $2`, replacementID, sr.slotID); err != nil {
			return false, err
		}
		usedByRound[sr.roundID][replacementID] = true
	}

	if err := tx.Commit(ctx); err != nil {
		return false, err
	}
	return true, nil
}

func (s *Server) handleDeleteMusician(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	musicianID := chi.URLParam(r, "musicianID")

	found, err := s.deleteMusicianAndBackfill(r.Context(), jam.ID, musicianID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete musician")
		return
	}
	if !found {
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

	found, err := s.deleteMusicianAndBackfill(r.Context(), jam.ID, musicianID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to drop you from the jam")
		return
	}
	if !found {
		writeError(w, http.StatusNotFound, "musician not found")
		return
	}

	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusNoContent, nil)
}
