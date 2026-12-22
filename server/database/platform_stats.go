package database

import (
	"context"
	_ "embed"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed migrations/20261221000000_add_platform_page_views.sql
var platformPageViewsMigration string

func EnsurePlatformStatsSchema(ctx context.Context, db *pgxpool.Pool) error {
	upMigration := strings.Split(platformPageViewsMigration, "-- +goose Down")[0]
	_, err := db.Exec(ctx, upMigration)
	return err
}
