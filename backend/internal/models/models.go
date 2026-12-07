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
	CreatedAt  time.Time `json:"createdAt"`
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
	// RoundAnnounced sits between upcoming and current: the control panel
	// puts a round here to flash its lineup full-screen on the visualizer
	// before the round actually goes live.
	RoundAnnounced RoundStatus = "announced"
	RoundCurrent   RoundStatus = "current"
	RoundPlayed    RoundStatus = "played"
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
// the visualizer.
type JamDetail struct {
	Jam            Jam               `json:"jam"`
	Musicians      []Musician        `json:"musicians"`
	Requirements   []RoleRequirement `json:"requirements"`
	Instruments    []Instrument      `json:"instruments"`
	AnnouncedRound *Round            `json:"announcedRound"`
	CurrentRound   *Round            `json:"currentRound"`
	NextRound      *Round            `json:"nextRound"`
}
