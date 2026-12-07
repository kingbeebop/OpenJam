package api

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"

	webpush "github.com/SherClockHolmes/webpush-go"
	"github.com/go-chi/chi/v5"

	"openjam/internal/models"
)

// handleGetVAPIDPublicKey hands out the server's public VAPID key so the
// browser can create a push subscription against it. Not jam-scoped —
// there's one push identity for the whole server.
func (s *Server) handleGetVAPIDPublicKey(w http.ResponseWriter, r *http.Request) {
	if s.VAPIDPublicKey == "" {
		writeError(w, http.StatusServiceUnavailable, "push notifications aren't configured on this server")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"publicKey": s.VAPIDPublicKey})
}

type subscribePushRequest struct {
	Endpoint string `json:"endpoint"`
	Keys     struct {
		P256dh string `json:"p256dh"`
		Auth   string `json:"auth"`
	} `json:"keys"`
}

// handleSubscribePush registers a browser push subscription against a
// musician's own entry — same public, id-is-the-capability model as the
// rest of the self-service routes.
func (s *Server) handleSubscribePush(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	musicianID := chi.URLParam(r, "musicianID")
	ctx := r.Context()

	var req subscribePushRequest
	if err := decodeJSON(r, &req); err != nil || req.Endpoint == "" || req.Keys.P256dh == "" || req.Keys.Auth == "" {
		writeError(w, http.StatusBadRequest, "invalid subscription")
		return
	}

	if _, err := s.fetchMusicianByID(ctx, jam.ID, musicianID); err != nil {
		writeError(w, http.StatusNotFound, "musician not found")
		return
	}

	_, err := s.DB.Exec(ctx, `
		INSERT INTO push_subscriptions (musician_id, endpoint, p256dh, auth)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (musician_id, endpoint) DO UPDATE SET p256dh = $3, auth = $4
	`, musicianID, req.Endpoint, req.Keys.P256dh, req.Keys.Auth)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save subscription")
		return
	}

	writeJSON(w, http.StatusCreated, map[string]bool{"subscribed": true})
}

func (s *Server) handleUnsubscribePush(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)
	musicianID := chi.URLParam(r, "musicianID")

	_, err := s.DB.Exec(r.Context(), `
		DELETE FROM push_subscriptions sub
		USING musicians m
		WHERE sub.musician_id = m.id AND m.id = $1 AND m.jam_id = $2
	`, musicianID, jam.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to remove subscription")
		return
	}
	writeJSON(w, http.StatusNoContent, nil)
}

type pushPayload struct {
	Title string `json:"title"`
	Body  string `json:"body"`
}

// notifyMusiciansOfRound pushes "you're up" to every musician slotted
// into the given round who has an active push subscription. Fire-and-
// forget from the caller's point of view — a push failing shouldn't fail
// the API request that triggered it, so each send just runs in its own
// goroutine and prunes dead subscriptions as it finds them.
func (s *Server) notifyMusiciansOfRound(ctx context.Context, round *models.Round) {
	if s.VAPIDPublicKey == "" || s.VAPIDPrivateKey == "" {
		return
	}

	body := "Round " + strconv.Itoa(round.RoundNumber) + " is up — head to the stage!"
	for _, slot := range round.Slots {
		if slot.MusicianID == nil {
			continue
		}
		go s.pushToMusician(ctx, *slot.MusicianID, "You're up! 🎤 ("+slot.Instrument+")", body)
	}
}

func (s *Server) pushToMusician(ctx context.Context, musicianID, title, body string) {
	rows, err := s.DB.Query(ctx, `
		SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE musician_id = $1
	`, musicianID)
	if err != nil {
		return
	}
	defer rows.Close()

	type sub struct {
		id, endpoint, p256dh, auth string
	}
	var subs []sub
	for rows.Next() {
		var sb sub
		if err := rows.Scan(&sb.id, &sb.endpoint, &sb.p256dh, &sb.auth); err == nil {
			subs = append(subs, sb)
		}
	}

	payload, err := json.Marshal(pushPayload{Title: title, Body: body})
	if err != nil {
		return
	}

	for _, sb := range subs {
		resp, err := webpush.SendNotification(payload, &webpush.Subscription{
			Endpoint: sb.endpoint,
			Keys:     webpush.Keys{P256dh: sb.p256dh, Auth: sb.auth},
		}, &webpush.Options{
			Subscriber:      s.VAPIDSubscriber,
			VAPIDPublicKey:  s.VAPIDPublicKey,
			VAPIDPrivateKey: s.VAPIDPrivateKey,
			TTL:             60,
		})
		if err != nil {
			continue
		}
		resp.Body.Close()
		// Gone / Not Found means the browser's subscription is dead —
		// stop trying it.
		if resp.StatusCode == http.StatusGone || resp.StatusCode == http.StatusNotFound {
			s.DB.Exec(ctx, `DELETE FROM push_subscriptions WHERE id = $1`, sb.id)
		}
	}
}
