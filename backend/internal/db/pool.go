package db

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Connect opens a pgx connection pool, retrying for a bit since in Docker
// Compose the app container can start before Postgres is ready to accept
// connections even behind a healthcheck race.
func Connect(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
	var pool *pgxpool.Pool
	var err error

	deadline := time.Now().Add(30 * time.Second)
	for {
		pool, err = pgxpool.New(ctx, databaseURL)
		if err == nil {
			pingCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
			err = pool.Ping(pingCtx)
			cancel()
			if err == nil {
				return pool, nil
			}
			pool.Close()
		}

		if time.Now().After(deadline) {
			return nil, fmt.Errorf("could not connect to database after retries: %w", err)
		}
		time.Sleep(time.Second)
	}
}
