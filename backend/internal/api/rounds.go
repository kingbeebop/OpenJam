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
	// Flex slots (instrument = '') sort after every real instrument
	// despite the empty string normally sorting first — otherwise an
	// unstructured seat would render ahead of the owner's actual role
	// requirements instead of after them.
	query += ` ORDER BY r.round_number ASC, (sl.instrument = '') ASC, sl.instrument ASC, sl.slot_index ASC`

	rows, err := s.DB.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	roundsByID := map[string]*models.Round{}
	order := []string{}

	for rows.Next() {
		var (
			roundID  string
			round    models.Round
			slotID   *string
			slotInst *string
			slotIdx  *int
			musID    *string
			musName  *string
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

// fetchCurrentAndNextRound finds whatever's playing (if anything) and
// "next" — the lowest-numbered upcoming round, which is always the one
// shown for editing on Manage and on the visualizer's NEXT UP screen
// whenever nothing is current.
func (s *Server) fetchCurrentAndNextRound(ctx context.Context, jamID string) (current, next *models.Round, err error) {
	rounds, err := s.fetchRounds(ctx, jamID, nil)
	if err != nil {
		return nil, nil, err
	}

	for i := range rounds {
		round := rounds[i]
		switch round.Status {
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
	return current, next, nil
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
		if round.Status != models.RoundCurrent {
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

// insertSchedule creates a whole batch of rounds (round_number 1..N) plus
// their slots in one transaction. Only ever called when the jam has no
// rounds yet (guarded by the callers) — the schedule is built once, up
// front, not round by round.
func (s *Server) insertSchedule(ctx context.Context, jamID string, schedule [][]generator.SlotPlan) ([]models.Round, error) {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	for i, plan := range schedule {
		roundNumber := i + 1
		var roundID string
		if err := tx.QueryRow(ctx, `
			INSERT INTO rounds (jam_id, round_number, status)
			VALUES ($1, $2, 'upcoming')
			RETURNING id
		`, jamID, roundNumber).Scan(&roundID); err != nil {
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
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	return s.fetchRounds(ctx, jamID, nil)
}

// insertSingleRound appends one round (and its slots) to an existing
// schedule, returning its id.
func (s *Server) insertSingleRound(ctx context.Context, jamID string, roundNumber int, plan []generator.SlotPlan) (string, error) {
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)

	var roundID string
	if err := tx.QueryRow(ctx, `
		INSERT INTO rounds (jam_id, round_number, status)
		VALUES ($1, $2, 'upcoming')
		RETURNING id
	`, jamID, roundNumber).Scan(&roundID); err != nil {
		return "", err
	}
	for _, slot := range plan {
		if _, err := tx.Exec(ctx, `
			INSERT INTO round_slots (round_id, instrument, slot_index, musician_id)
			VALUES ($1, $2, $3, $4)
		`, roundID, slot.Instrument, slot.SlotIndex, slot.MusicianID); err != nil {
			return "", err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return "", err
	}
	return roundID, nil
}

// extendScheduleByOne generates and inserts exactly one more round for
// an open-ended jam, carrying forward historical play counts the same
// way GenerateSchedule does (loadMusicianOptions already aggregates
// play counts across every existing round regardless of status, so
// this round picks up the rotation right where the schedule left off).
// Requirements are entirely optional — with none configured, the round
// is built purely from flex slots (see generator.Generate). Returns
// (nil, nil) — not an error — only on an unexpected DB-load failure,
// so callers can treat "couldn't extend" as a non-fatal,
// self-healing-next-time situation.
func (s *Server) extendScheduleByOne(ctx context.Context, jam *models.Jam, roundNumber int) (*models.Round, error) {
	requirements, err := s.loadRequirementsForGenerator(ctx, jam.ID)
	if err != nil {
		return nil, err
	}

	var plan []generator.SlotPlan
	if jam.AutoAssign {
		musicians, err := s.loadMusicianOptions(ctx, jam.ID)
		if err != nil {
			return nil, err
		}
		rng := rand.New(rand.NewSource(time.Now().UnixNano()))
		plan = generator.Generate(requirements, musicians, headcountOptions(jam), rng)
	} else {
		plan = generator.Empty(requirements, headcountOptions(jam))
	}

	roundID, err := s.insertSingleRound(ctx, jam.ID, roundNumber, plan)
	if err != nil {
		return nil, err
	}
	return s.loadRound(ctx, roundID)
}

// bootstrapScheduleIfPossible best-effort creates a jam's initial
// schedule the moment it goes active, so the common case doesn't need
// a separate manual "build the lineup" click — role requirements are
// entirely optional now (flex slots fill the gap, see
// generator.Generate), so this only skips when a schedule somehow
// already exists. Manage's "Build the lineup" panel stays as the
// fallback for the one case this can still legitimately miss: an
// unexpected DB-load failure.
func (s *Server) bootstrapScheduleIfPossible(ctx context.Context, jam *models.Jam) {
	existing, err := s.fetchRounds(ctx, jam.ID, nil)
	if err != nil || len(existing) > 0 {
		return
	}
	requirements, err := s.loadRequirementsForGenerator(ctx, jam.ID)
	if err != nil {
		return
	}
	musicians, err := s.loadMusicianOptions(ctx, jam.ID)
	if err != nil {
		return
	}

	numRounds := resolveNumRounds(0, jam, requirements, musicians)
	schedule := make([][]generator.SlotPlan, numRounds)
	if jam.AutoAssign {
		rng := rand.New(rand.NewSource(time.Now().UnixNano()))
		schedule = generator.GenerateSchedule(requirements, musicians, numRounds, headcountOptions(jam), rng)
	} else {
		for i := range schedule {
			schedule[i] = generator.Empty(requirements, headcountOptions(jam))
		}
	}

	s.insertSchedule(ctx, jam.ID, schedule) //nolint:errcheck // best-effort; Manage's fallback panel covers failure
}

type generateScheduleRequest struct {
	NumRounds int `json:"numRounds"`
}

// resolveScheduleInputs loads requirements/musicians for building a
// schedule, writing the appropriate error response itself (and
// returning ok=false) if a schedule already exists. Role requirements
// are entirely optional — a jam with none still gets a schedule built
// purely from flex slots (see generator.Generate).
func (s *Server) resolveScheduleInputs(w http.ResponseWriter, r *http.Request, jamID string) ([]generator.Requirement, []generator.MusicianOption, bool) {
	ctx := r.Context()

	existing, err := s.fetchRounds(ctx, jamID, nil)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to check for an existing schedule")
		return nil, nil, false
	}
	if len(existing) > 0 {
		writeError(w, http.StatusConflict, "a lineup schedule already exists for this jam")
		return nil, nil, false
	}

	requirements, err := s.loadRequirementsForGenerator(ctx, jamID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load requirements")
		return nil, nil, false
	}

	musicians, err := s.loadMusicianOptions(ctx, jamID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load roster")
		return nil, nil, false
	}

	return requirements, musicians, true
}

// hasFixedRoundCount is true for a "finite" jam — one with an explicit
// MaxRounds cap, whose entire schedule is known and generated up front.
// Without that cap (an "infinite jam," or one bounded only by a wall-
// clock EndAt with no known round count), the schedule instead grows
// one round at a time via extendScheduleByOne as each round starts —
// see handleStartRound.
func hasFixedRoundCount(jam *models.Jam) bool {
	return jam.MaxRounds != nil
}

// infiniteModeHeadStart is how many rounds an open-ended jam generates
// up front: enough that round 2 is already staged the moment round 1
// starts, without pretending to know how long the jam will actually
// run. Reusing the same musicians round after round from then on is
// completely fine — see generator.GenerateSchedule's doc comment.
const infiniteModeHeadStart = 2

// resolveNumRounds figures out how many rounds to generate up front: an
// explicit request wins (clamped to the jam's MaxRounds cap, if any);
// otherwise MaxRounds itself if the jam is finite (no point generating
// more than it'll ever be allowed to play); otherwise just enough of a
// head start for an open-ended jam that grows on demand.
func resolveNumRounds(requested int, jam *models.Jam, requirements []generator.Requirement, musicians []generator.MusicianOption) int {
	if requested > 0 {
		if jam.MaxRounds != nil && requested > *jam.MaxRounds {
			return *jam.MaxRounds
		}
		return requested
	}
	if jam.MaxRounds != nil {
		return *jam.MaxRounds
	}
	return infiniteModeHeadStart
}

func headcountOptions(jam *models.Jam) generator.Options {
	return generator.Options{MinMembers: jam.MinMembersPerRound, MaxMembers: jam.MaxMembersPerRound}
}

func (s *Server) handleGenerateSchedule(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	ctx := r.Context()

	var req generateScheduleRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	requirements, musicians, ok := s.resolveScheduleInputs(w, r, jam.ID)
	if !ok {
		return
	}

	numRounds := resolveNumRounds(req.NumRounds, jam, requirements, musicians)

	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
	schedule := generator.GenerateSchedule(requirements, musicians, numRounds, headcountOptions(jam), rng)

	rounds, err := s.insertSchedule(ctx, jam.ID, schedule)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create the schedule")
		return
	}

	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusCreated, rounds)
}

func (s *Server) handleCreateManualSchedule(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	ctx := r.Context()

	var req generateScheduleRequest
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	requirements, musicians, ok := s.resolveScheduleInputs(w, r, jam.ID)
	if !ok {
		return
	}

	numRounds := resolveNumRounds(req.NumRounds, jam, requirements, musicians)

	schedule := make([][]generator.SlotPlan, numRounds)
	for i := range schedule {
		schedule[i] = generator.Empty(requirements, headcountOptions(jam))
	}

	rounds, err := s.insertSchedule(ctx, jam.ID, schedule)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create the schedule")
		return
	}

	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusCreated, rounds)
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

// handleStartRound is Manage's "Start Round" button: it starts whichever
// upcoming round is next in line (lowest round_number) — never an
// arbitrary one, so rounds always play in schedule order. Fails if
// another round is already current (End it first) or nothing's left to
// start. On success, it also fires the "you're up next" push to
// whoever's in the round after this one, since that round has now
// become "next" on Manage/the visualizer.
func (s *Server) handleStartRound(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	ctx := r.Context()

	rounds, err := s.fetchRounds(ctx, jam.ID, nil)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load rounds")
		return
	}

	var next, afterNext *models.Round
	for i := range rounds {
		switch rounds[i].Status {
		case models.RoundCurrent:
			writeError(w, http.StatusConflict, "a round is already current — end it before starting the next one")
			return
		case models.RoundUpcoming:
			if next == nil || rounds[i].RoundNumber < next.RoundNumber {
				afterNext = next
				r := rounds[i]
				next = &r
			} else if afterNext == nil || rounds[i].RoundNumber < afterNext.RoundNumber {
				r := rounds[i]
				afterNext = &r
			}
		}
	}
	if next == nil {
		writeError(w, http.StatusNotFound, "no upcoming round to start")
		return
	}

	if jam.MaxRounds != nil && next.RoundNumber > *jam.MaxRounds {
		writeError(w, http.StatusConflict, "the jam's max rounds has already been reached")
		return
	}
	if jam.EndAt != nil {
		now := time.Now()
		projectedEnd := now
		if jam.RoundDurationSeconds != nil {
			projectedEnd = now.Add(time.Duration(*jam.RoundDurationSeconds) * time.Second)
		}
		if !projectedEnd.Before(*jam.EndAt) {
			writeError(w, http.StatusConflict, "starting another round now would run past the jam's end time")
			return
		}
	}

	if _, err := s.DB.Exec(ctx, `
		UPDATE rounds SET status = 'current', started_at = now() WHERE id = $1
	`, next.ID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to start round")
		return
	}

	// Open-ended jams always keep one round staged ahead: by the time
	// this one's current, "next" should already be known rather than
	// waiting for End Round to generate it. A fixed-count jam's whole
	// schedule was already generated up front, so there's nothing to
	// extend there.
	if afterNext == nil && !hasFixedRoundCount(jam) {
		if extended, err := s.extendScheduleByOne(ctx, jam, next.RoundNumber+1); err == nil {
			afterNext = extended
		}
	}

	round, err := s.loadRound(ctx, next.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load round")
		return
	}
	s.Broker.Publish(jam.ID)
	if afterNext != nil {
		s.notifyMusiciansOfRound(context.WithoutCancel(ctx), afterNext)
	}
	writeJSON(w, http.StatusOK, round)
}

// handleEndRound is Manage's "End Round" button: whatever's current
// becomes played. The visualizer picks this up over SSE and fades into
// its NEXT UP screen until the operator hits Start Round again.
func (s *Server) handleEndRound(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)

	tag, err := s.DB.Exec(r.Context(), `
		UPDATE rounds SET status = 'played' WHERE jam_id = $1 AND status = 'current'
	`, jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to end round")
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, http.StatusNotFound, "no round is currently playing")
		return
	}

	s.Broker.Publish(jam.ID)
	writeJSON(w, http.StatusOK, map[string]bool{"ended": true})
}
