package api

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Server holds shared dependencies for all HTTP handlers.
type Server struct {
	DB     *pgxpool.Pool
	Broker *Broker

	// Web Push identity. VAPIDPublicKey/VAPIDPrivateKey empty means push
	// notifications are disabled — endpoints degrade gracefully rather
	// than erroring the whole app.
	VAPIDPublicKey  string
	VAPIDPrivateKey string
	VAPIDSubscriber string
}

// NewRouter builds the full chi router for the API.
func NewRouter(s *Server, allowedOrigins []string) http.Handler {
	r := chi.NewRouter()

	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   allowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Content-Type", "X-Owner-Token"},
		AllowCredentials: false,
		MaxAge:           300,
	}))

	r.Get("/api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	r.Get("/api/push/vapid-public-key", s.handleGetVAPIDPublicKey)

	r.Route("/api/jams", func(r chi.Router) {
		r.Post("/", s.handleCreateJam)

		r.Route("/{slug}", func(r chi.Router) {
			r.Use(s.loadJam)

			r.Get("/", s.handleGetJam)
			r.Get("/events", s.handleJamEvents) // public SSE stream of "something changed"
			r.Get("/rounds", s.handleListRounds)
			r.Get("/requirements", s.handleGetRequirements)
			r.Get("/instruments", s.handleListInstruments)
			r.Post("/instruments", s.handleAddInstrument) // public — anyone signing up can add one
			r.Post("/musicians", s.handleAddMusician)     // public self-signup

			// Self-service: a musician can manage their own roster entry
			// using just their musician id as the capability (the link
			// they land on after signing up), no owner token needed.
			r.Get("/musicians/{musicianID}/self", s.handleGetMusicianSelf)
			r.Put("/musicians/{musicianID}/self", s.handleUpdateMusicianSelf)
			r.Delete("/musicians/{musicianID}/self", s.handleDeleteMusicianSelf)
			r.Post("/musicians/{musicianID}/self/push-subscription", s.handleSubscribePush)
			r.Delete("/musicians/{musicianID}/self/push-subscription", s.handleUnsubscribePush)

			r.Group(func(r chi.Router) {
				r.Use(s.requireOwner)

				r.Post("/start", s.handleStartJam)
				r.Put("/round-duration", s.handleUpdateRoundDuration)
				r.Put("/round-limits", s.handleUpdateRoundLimits)

				r.Put("/musicians/{musicianID}", s.handleUpdateMusician)
				r.Delete("/musicians/{musicianID}", s.handleDeleteMusician)

				r.Put("/requirements", s.handleUpdateRequirements)

				r.Post("/rounds/generate-schedule", s.handleGenerateSchedule)
				r.Post("/rounds/create-manual-schedule", s.handleCreateManualSchedule)
				r.Put("/rounds/{roundID}/slots/{slotID}", s.handleUpdateSlot)
				r.Post("/rounds/start", s.handleStartRound)
				r.Post("/rounds/end", s.handleEndRound)
			})
		})
	})

	return r
}
