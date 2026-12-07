package api

import (
	"fmt"
	"net/http"
	"time"
)

const heartbeatInterval = 25 * time.Second

// handleJamEvents is a Server-Sent Events stream: every time something
// about this jam changes (roster, requirements, rounds, ...), subscribers
// get a tiny "update" event and are expected to refetch the REST
// endpoints themselves. No payload diffing, just an invalidation signal.
func (s *Server) handleJamEvents(w http.ResponseWriter, r *http.Request) {
	jam := jamFromCtx(r)

	flusher, ok := w.(http.Flusher)
	if !ok {
		writeError(w, http.StatusInternalServerError, "streaming not supported")
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.WriteHeader(http.StatusOK)

	updates, unsubscribe := s.Broker.Subscribe(jam.ID)
	defer unsubscribe()

	fmt.Fprint(w, "event: connected\ndata: ok\n\n")
	flusher.Flush()

	heartbeat := time.NewTicker(heartbeatInterval)
	defer heartbeat.Stop()

	for {
		select {
		case <-r.Context().Done():
			return
		case <-updates:
			fmt.Fprint(w, "event: update\ndata: update\n\n")
			flusher.Flush()
		case <-heartbeat.C:
			fmt.Fprint(w, ": heartbeat\n\n")
			flusher.Flush()
		}
	}
}
