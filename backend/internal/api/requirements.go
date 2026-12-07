package api

import (
	"context"
	"net/http"
	"strings"

	"openjam/internal/models"
)

type requirementInput struct {
	Instrument string `json:"instrument"`
	MinCount   int    `json:"minCount"`
	MaxCount   int    `json:"maxCount"`
}

type updateRequirementsRequest struct {
	Requirements []requirementInput `json:"requirements"`
}

func (s *Server) fetchRequirements(ctx context.Context, jamID string) ([]models.RoleRequirement, error) {
	rows, err := s.DB.Query(ctx, `
		SELECT id, jam_id, instrument, min_count, max_count, sort_order
		FROM role_requirements
		WHERE jam_id = $1
		ORDER BY sort_order ASC
	`, jamID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	reqs := []models.RoleRequirement{}
	for rows.Next() {
		var req models.RoleRequirement
		if err := rows.Scan(&req.ID, &req.JamID, &req.Instrument, &req.MinCount, &req.MaxCount, &req.SortOrder); err != nil {
			return nil, err
		}
		reqs = append(reqs, req)
	}
	return reqs, rows.Err()
}

func (s *Server) handleGetRequirements(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	reqs, err := s.fetchRequirements(r.Context(), jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load requirements")
		return
	}
	writeJSON(w, http.StatusOK, reqs)
}

// handleUpdateRequirements replaces the jam's entire requirement list.
// Rounds already created keep whatever slot shape they were generated
// with; only future rounds pick up the new requirements.
func (s *Server) handleUpdateRequirements(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)

	var req updateRequirementsRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	for _, item := range req.Requirements {
		if strings.TrimSpace(item.Instrument) == "" {
			writeError(w, http.StatusBadRequest, "instrument name is required")
			return
		}
		if item.MinCount < 0 || item.MaxCount < item.MinCount {
			writeError(w, http.StatusBadRequest, "minCount/maxCount must satisfy 0 <= min <= max")
			return
		}
	}

	ctx := r.Context()
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update requirements")
		return
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx, `DELETE FROM role_requirements WHERE jam_id = $1`, jam.ID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update requirements")
		return
	}

	for i, item := range req.Requirements {
		instrument := strings.ToLower(strings.TrimSpace(item.Instrument))
		if _, err := tx.Exec(ctx, `
			INSERT INTO role_requirements (jam_id, instrument, min_count, max_count, sort_order)
			VALUES ($1, $2, $3, $4, $5)
		`, jam.ID, instrument, item.MinCount, item.MaxCount, i); err != nil {
			writeError(w, http.StatusInternalServerError, "failed to update requirements")
			return
		}
	}

	if err := tx.Commit(ctx); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update requirements")
		return
	}

	reqs, err := s.fetchRequirements(ctx, jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load requirements")
		return
	}
	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusOK, reqs)
}
