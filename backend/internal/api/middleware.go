package api

import (
	"context"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"openjam/internal/models"
)

type ctxKey string

const jamCtxKey ctxKey = "jam"

// loadJam resolves the :slug URL param to a jam and stashes it on the
// request context, or 404s. Every route under /api/jams/{slug}/... uses it.
func (s *Server) loadJam(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		slug := chi.URLParam(r, "slug")

		var jam models.Jam
		err := s.DB.QueryRow(r.Context(), `
			SELECT id, name, slug, owner_token, status, auto_assign, round_duration_seconds, created_at FROM jams WHERE slug = $1
		`, slug).Scan(&jam.ID, &jam.Name, &jam.Slug, &jam.OwnerToken, &jam.Status, &jam.AutoAssign, &jam.RoundDurationSeconds, &jam.CreatedAt)
		if err == pgx.ErrNoRows {
			writeError(w, http.StatusNotFound, "jam not found")
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to load jam")
			return
		}

		ctx := context.WithValue(r.Context(), jamCtxKey, &jam)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// requireOwner checks the X-Owner-Token header against the jam loaded by
// loadJam. It must run after loadJam in the middleware chain.
func (s *Server) requireOwner(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		jam := jamFromCtx(r)
		token := r.Header.Get("X-Owner-Token")
		if token == "" || jam == nil || token != jam.OwnerToken {
			writeError(w, http.StatusForbidden, "invalid or missing owner token")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func jamFromCtx(r *http.Request) *models.Jam {
	jam, _ := r.Context().Value(jamCtxKey).(*models.Jam)
	return jam
}
