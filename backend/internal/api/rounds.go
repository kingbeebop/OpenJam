package api

import (
	"context"
	"math/rand"
	"net/http"
	"sort"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"openjam/internal/generator"
	"openjam/internal/models"
)

// fetchRoundsByStatus loads rounds (with their slots, and musician names
// joined in) for a jam, optionally filtered to a single status.
func (s *Server) fetchRounds(ctx context.Context, jamID string, status *models.RoundStatus) ([]models.Round, error) {
	query := `
		SELECT r.id, r.jam_id, r.round_number, r.status, r.created_at, r.started_at,
		       sl.id, sl.instrument, sl.slot_index, sl.musician_id, m.name
		FROM rounds r
		LEFT JOIN round_slots sl ON sl.round_id = r.id
		LEFT JOIN musicians m ON m.id = sl.musician_id
		WHERE r.jam_id = $1
	`
	args := []any{jamID}
	if status != nil {
		query += ` AND r.status = $2`
		args = append(args, *status)
	}
	query += ` ORDER BY r.round_number ASC, sl.instrument ASC, sl.slot_index ASC`

	rows, err := s.DB.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	roundsByID := map[string]*models.Round{}
	order := []string{}

	for rows.Next() {
		var (
			roundID   string
			round     models.Round
			slotID    *string
			slotInst  *string
			slotIdx   *int
			musID     *string
			musName   *string
		)
		if err := rows.Scan(
			&roundID, &round.JamID, &round.RoundNumber, &round.Status, &round.CreatedAt, &round.StartedAt,
			&slotID, &slotInst, &slotIdx, &musID, &musName,
		); err != nil {
			return nil, err
		}

		existing, ok := roundsByID[roundID]
		if !ok {
			round.ID = roundID
			round.Slots = []models.RoundSlot{}
			roundsByID[roundID] = &round
			existing = &round
			order = append(order, roundID)
		}

		if slotID != nil {
			existing.Slots = append(existing.Slots, models.RoundSlot{
				ID:           *slotID,
				RoundID:      roundID,
				Instrument:   *slotInst,
				SlotIndex:    *slotIdx,
				MusicianID:   musID,
				MusicianName: musName,
			})
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	result := make([]models.Round, 0, len(order))
	for _, id := range order {
		result = append(result, *roundsByID[id])
	}
	return result, nil
}

func (s *Server) fetchCurrentAndNextRound(ctx context.Context, jamID string) (announced, current, next *models.Round, err error) {
	rounds, err := s.fetchRounds(ctx, jamID, nil)
	if err != nil {
		return nil, nil, nil, err
	}

	for i := range rounds {
		round := rounds[i]
		switch round.Status {
		case models.RoundAnnounced:
			if announced == nil {
				announced = &round
			}
		case models.RoundCurrent:
			if current == nil {
				current = &round
			}
		case models.RoundUpcoming:
			if next == nil || round.RoundNumber < next.RoundNumber {
				r := round
				next = &r
			}
		}
	}
	return announced, current, next, nil
}

// musicianSelfResponse figures out where a musician stands in the
// lineup: already on stage this round, N upcoming rounds away, or not
// slotted into anything yet.
func (s *Server) musicianSelfResponse(ctx context.Context, jam *models.Jam, musician models.Musician) (MusicianSelfResponse, error) {
	resp := MusicianSelfResponse{Musician: musician, JamName: jam.Name, Status: "unscheduled"}

	rounds, err := s.fetchRounds(ctx, jam.ID, nil)
	if err != nil {
		return resp, err
	}

	for i := range rounds {
		round := rounds[i]
		if round.Status != models.RoundAnnounced && round.Status != models.RoundCurrent {
			continue
		}
		for _, slot := range round.Slots {
			if slot.MusicianID != nil && *slot.MusicianID == musician.ID {
				resp.Status = string(round.Status)
				resp.Round = &round
				return resp, nil
			}
		}
	}

	upcoming := make([]models.Round, 0)
	for i := range rounds {
		if rounds[i].Status == models.RoundUpcoming {
			upcoming = append(upcoming, rounds[i])
		}
	}
	sort.Slice(upcoming, func(i, j int) bool { return upcoming[i].RoundNumber < upcoming[j].RoundNumber })

	for i, round := range upcoming {
		for _, slot := range round.Slots {
			if slot.MusicianID != nil && *slot.MusicianID == musician.ID {
				roundsUntil := i
				resp.Status = "upcoming"
				resp.RoundsUntil = &roundsUntil
				r := round
				resp.Round = &r
				return resp, nil
			}
		}
	}

	return resp, nil
}

func (s *Server) handleListRounds(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	rounds, err := s.fetchRounds(r.Context(), jam.ID, nil)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load rounds")
		return
	}
	writeJSON(w, http.StatusOK, rounds)
}

// loadRequirementsForGenerator pulls role_requirements into the shape the
// generator package expects.
func (s *Server) loadRequirementsForGenerator(ctx context.Context, jamID string) ([]generator.Requirement, error) {
	reqs, err := s.fetchRequirements(ctx, jamID)
	if err != nil {
		return nil, err
	}
	out := make([]generator.Requirement, len(reqs))
	for i, req := range reqs {
		out[i] = generator.Requirement{
			Instrument: req.Instrument,
			MinCount:   req.MinCount,
			MaxCount:   req.MaxCount,
			SortOrder:  req.SortOrder,
		}
	}
	return out, nil
}

// loadMusicianOptions pulls the roster plus each musician's historical
// slot count (across any round status) for fairness weighting.
func (s *Server) loadMusicianOptions(ctx context.Context, jamID string) ([]generator.MusicianOption, error) {
	rows, err := s.DB.Query(ctx, `
		SELECT m.id, m.instruments,
		       COALESCE((SELECT COUNT(*) FROM round_slots sl WHERE sl.musician_id = m.id), 0) AS play_count
		FROM musicians m
		WHERE m.jam_id = $1
	`, jamID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	options := []generator.MusicianOption{}
	for rows.Next() {
		var opt generator.MusicianOption
		if err := rows.Scan(&opt.ID, &opt.Instruments, &opt.PlayCount); err != nil {
			return nil, err
		}
		options = append(options, opt)
	}
	return options, rows.Err()
}

func (s *Server) nextRoundNumber(ctx context.Context, jamID string) (int, error) {
	var max *int
	err := s.DB.QueryRow(ctx, `SELECT MAX(round_number) FROM rounds WHERE jam_id = $1`, jamID).Scan(&max)
	if err != nil {
		return 0, err
	}
	if max == nil {
		return 1, nil
	}
	return *max + 1, nil
}

// insertRound creates a round row plus its slots (from a generator plan)
// in one transaction, then returns the fully loaded round.
func (s *Server) insertRound(ctx context.Context, jamID string, plan []generator.SlotPlan) (*models.Round, error) {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	roundNumber, err := s.nextRoundNumber(ctx, jamID)
	if err != nil {
		return nil, err
	}

	var roundID string
	err = tx.QueryRow(ctx, `
		INSERT INTO rounds (jam_id, round_number, status)
		VALUES ($1, $2, 'upcoming')
		RETURNING id
	`, jamID, roundNumber).Scan(&roundID)
	if err != nil {
		return nil, err
	}

	for _, slot := range plan {
		if _, err := tx.Exec(ctx, `
			INSERT INTO round_slots (round_id, instrument, slot_index, musician_id)
			VALUES ($1, $2, $3, $4)
		`, roundID, slot.Instrument, slot.SlotIndex, slot.MusicianID); err != nil {
			return nil, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	return s.loadRound(ctx, roundID)
}

func (s *Server) loadRound(ctx context.Context, roundID string) (*models.Round, error) {
	var jamID string
	if err := s.DB.QueryRow(ctx, `SELECT jam_id FROM rounds WHERE id = $1`, roundID).Scan(&jamID); err != nil {
		return nil, err
	}
	rounds, err := s.fetchRounds(ctx, jamID, nil)
	if err != nil {
		return nil, err
	}
	for i := range rounds {
		if rounds[i].ID == roundID {
			return &rounds[i], nil
		}
	}
	return nil, pgx.ErrNoRows
}

func (s *Server) handleGenerateRound(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	ctx := r.Context()

	requirements, err := s.loadRequirementsForGenerator(ctx, jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load requirements")
		return
	}
	if len(requirements) == 0 {
		writeError(w, http.StatusBadRequest, "set at least one role requirement before generating a round")
		return
	}

	musicians, err := s.loadMusicianOptions(ctx, jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load roster")
		return
	}

	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
	plan := generator.Generate(requirements, musicians, rng)

	round, err := s.insertRound(ctx, jam.ID, plan)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create round")
		return
	}

	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusCreated, round)
}

func (s *Server) handleCreateManualRound(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	ctx := r.Context()

	requirements, err := s.loadRequirementsForGenerator(ctx, jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load requirements")
		return
	}
	if len(requirements) == 0 {
		writeError(w, http.StatusBadRequest, "set at least one role requirement before adding a round")
		return
	}

	plan := generator.Empty(requirements)

	round, err := s.insertRound(ctx, jam.ID, plan)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create round")
		return
	}

	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusCreated, round)
}

type updateSlotRequest struct {
	MusicianID *string `json:"musicianId"`
}

func (s *Server) handleUpdateSlot(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	roundID := chi.URLParam(r, "roundID")
	slotID := chi.URLParam(r, "slotID")
	ctx := r.Context()

	var req updateSlotRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	// Scope the update through rounds to make sure the round/slot actually
	// belongs to this jam (owner token is already verified for the jam).
	tag, err := s.DB.Exec(ctx, `
		UPDATE round_slots sl
		SET musician_id = $1
		FROM rounds r
		WHERE sl.id = $2 AND sl.round_id = r.id AND r.id = $3 AND r.jam_id = $4
	`, req.MusicianID, slotID, roundID, jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update slot")
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, http.StatusNotFound, "slot not found")
		return
	}

	round, err := s.loadRound(ctx, roundID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load round")
		return
	}
	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusOK, round)
}

// handleAdvanceRound closes out whatever was playing and announces the
// next one: the control panel's "Next round" action. The round doesn't
// go fully "current" yet — that happens once the operator hits
// "start"/"progress" (handleProgressRound), which is what flips the
// visualizer from the full-screen lineup takeover to the normal view.
func (s *Server) handleAdvanceRound(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	roundID := chi.URLParam(r, "roundID")
	ctx := r.Context()

	tx, err := s.DB.Begin(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to advance round")
		return
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx, `
		UPDATE rounds SET status = 'played' WHERE jam_id = $1 AND status = 'current'
	`, jam.ID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to advance round")
		return
	}

	tag, err := tx.Exec(ctx, `
		UPDATE rounds SET status = 'announced'
		WHERE id = $1 AND jam_id = $2 AND status = 'upcoming'
	`, roundID, jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to advance round")
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, http.StatusNotFound, "round not found or not upcoming")
		return
	}

	if err := tx.Commit(ctx); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to advance round")
		return
	}

	round, err := s.loadRound(ctx, roundID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load round")
		return
	}
	s.Broker.Publish(jam.ID)
	s.notifyMusiciansOfRound(context.WithoutCancel(ctx), round)
	writeJSON(w, http.StatusOK, round)
}

// handleProgressRound flips an announced round to current — the
// control panel's "Start" button, which also tells the visualizer to
// drop the full-screen takeover and go back to its normal ambient view.
func (s *Server) handleProgressRound(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	roundID := chi.URLParam(r, "roundID")
	ctx := r.Context()

	tag, err := s.DB.Exec(ctx, `
		UPDATE rounds SET status = 'current', started_at = now()
		WHERE id = $1 AND jam_id = $2 AND status = 'announced'
	`, roundID, jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to start round")
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, http.StatusNotFound, "round not found or not announced")
		return
	}

	round, err := s.loadRound(ctx, roundID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load round")
		return
	}
	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusOK, round)
}

func (s *Server) handleDeleteRound(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	roundID := chi.URLParam(r, "roundID")

	tag, err := s.DB.Exec(r.Context(), `
		DELETE FROM rounds WHERE id = $1 AND jam_id = $2 AND status = 'upcoming'
	`, roundID, jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete round")
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, http.StatusNotFound, "round not found or not deletable (only upcoming rounds can be deleted)")
		return
	}

	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusNoContent, nil)
}
