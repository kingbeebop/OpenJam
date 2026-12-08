package models

import "time"

type JamStatus string

const (
	JamRegistration JamStatus = "registration"
	JamActive       JamStatus = "active"
)

type Jam struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	Slug       string    `json:"slug"`
	OwnerToken string    `json:"-"`
	Status     JamStatus `json:"status"`
	AutoAssign bool      `json:"autoAssign"`
	// RoundDurationSeconds is optional — nil means no time limit.
	// The frontend counts down from it once a round's startedAt is set,
	// and keeps counting into negative numbers if a round runs long.
	RoundDurationSeconds *int `json:"roundDurationSeconds"`
	// MinMembersPerRound/MaxMembersPerRound optionally cap total
	// headcount for a round regardless of the instrument mix (on top
	// of, not instead of, each role's own min/max).
	MinMembersPerRound *int `json:"minMembersPerRound"`
	MaxMembersPerRound *int `json:"maxMembersPerRound"`
	// MaxRounds and EndAt are mutually exclusive: at most one is ever
	// set. Both optional — nil means no cap on how long the jam runs.
	MaxRounds *int       `json:"maxRounds"`
	EndAt     *time.Time `json:"endAt"`
	CreatedAt time.Time  `json:"createdAt"`
}

type Instrument struct {
	ID        string `json:"id"`
	JamID     string `json:"jamId"`
	Name      string `json:"name"`
	SortOrder int    `json:"sortOrder"`
}

type Musician struct {
	ID          string    `json:"id"`
	JamID       string    `json:"jamId"`
	Name        string    `json:"name"`
	Instruments []string  `json:"instruments"`
	CreatedAt   time.Time `json:"createdAt"`
}

type RoleRequirement struct {
	ID         string `json:"id"`
	JamID      string `json:"jamId"`
	Instrument string `json:"instrument"`
	MinCount   int    `json:"minCount"`
	MaxCount   int    `json:"maxCount"`
	SortOrder  int    `json:"sortOrder"`
}

type RoundStatus string

const (
	RoundUpcoming RoundStatus = "upcoming"
	RoundCurrent  RoundStatus = "current"
	RoundPlayed   RoundStatus = "played"
)

type RoundSlot struct {
	ID           string  `json:"id"`
	RoundID      string  `json:"roundId"`
	Instrument   string  `json:"instrument"`
	SlotIndex    int     `json:"slotIndex"`
	MusicianID   *string `json:"musicianId"`
	MusicianName *string `json:"musicianName,omitempty"`
}

type Round struct {
	ID          string      `json:"id"`
	JamID       string      `json:"jamId"`
	RoundNumber int         `json:"roundNumber"`
	Status      RoundStatus `json:"status"`
	CreatedAt   time.Time   `json:"createdAt"`
	StartedAt   *time.Time  `json:"startedAt"`
	Slots       []RoundSlot `json:"slots"`
}

// JamDetail is the full payload returned for a jam: roster, requirements,
// and the current/next rounds, used by the public page, manage page, and
// the visualizer. NextRound is always "the lowest-numbered upcoming
// round," regardless of whether one is current — that's what the
// manage screen lets you edit ahead of time, and what the visualizer
// shows on its NEXT UP screen whenever nothing is current.
type JamDetail struct {
	Jam          Jam               `json:"jam"`
	Musicians    []Musician        `json:"musicians"`
	Requirements []RoleRequirement `json:"requirements"`
	Instruments  []Instrument      `json:"instruments"`
	CurrentRound *Round            `json:"currentRound"`
	NextRound    *Round            `json:"nextRound"`
}
