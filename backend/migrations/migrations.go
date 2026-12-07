// Package migrations embeds the project's SQL migration files so the
// backend binary can carry and apply them without needing the source tree
// present at runtime (important once this is baked into a Docker image).
package migrations

import "embed"

//go:embed *.sql
var Files embed.FS
