package db

import (
	"context"
	"fmt"
	"io/fs"
	"log"
	"sort"

	"github.com/jackc/pgx/v5/pgxpool"

	"openjam/migrations"
)

// Migrate applies every .sql file under migrations/ in filename order,
// tracking what's already been run in a schema_migrations table. It's a
// deliberately tiny stand-in for a migration tool, sized for this project.
func Migrate(ctx context.Context, pool *pgxpool.Pool) error {
	migrationFiles := migrations.Files
	_, err := pool.Exec(ctx, `
		CREATE TABLE IF NOT EXISTS schema_migrations (
			filename text PRIMARY KEY,
			applied_at timestamptz NOT NULL DEFAULT now()
		)
	`)
	if err != nil {
		return fmt.Errorf("creating schema_migrations table: %w", err)
	}

	entries, err := fs.Glob(migrationFiles, "*.sql")
	if err != nil {
		return fmt.Errorf("globbing migrations: %w", err)
	}
	sort.Strings(entries)

	for _, path := range entries {
		var already bool
		err := pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE filename = $1)`, path).Scan(&already)
		if err != nil {
			return fmt.Errorf("checking migration state for %s: %w", path, err)
		}
		if already {
			continue
		}

		contents, err := fs.ReadFile(migrationFiles, path)
		if err != nil {
			return fmt.Errorf("reading migration %s: %w", path, err)
		}

		tx, err := pool.Begin(ctx)
		if err != nil {
			return fmt.Errorf("beginning tx for migration %s: %w", path, err)
		}

		if _, err := tx.Exec(ctx, string(contents)); err != nil {
			tx.Rollback(ctx)
			return fmt.Errorf("applying migration %s: %w", path, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO schema_migrations (filename) VALUES ($1)`, path); err != nil {
			tx.Rollback(ctx)
			return fmt.Errorf("recording migration %s: %w", path, err)
		}
		if err := tx.Commit(ctx); err != nil {
			return fmt.Errorf("committing migration %s: %w", path, err)
		}

		log.Printf("applied migration %s", path)
	}

	return nil
}
