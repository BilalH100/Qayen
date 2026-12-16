package services

import (
	"context"

	sqlc "kayena/server/database/generated"
)

type PlatformStats struct {
	Pharmacies  int64 `json:"pharmacies"`
	Users       int64 `json:"users"`
	Medications int64 `json:"medications"`
}

type PlatformStatsService interface {
	Get(ctx context.Context) (PlatformStats, error)
}

type platformStatsService struct {
	db sqlc.DBTX
}

func NewPlatformStatsService(db sqlc.DBTX) PlatformStatsService {
	return &platformStatsService{db: db}
}

func (s *platformStatsService) Get(ctx context.Context) (PlatformStats, error) {
	var stats PlatformStats
	err := s.db.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*) FROM pharmacies),
			(SELECT COUNT(*) FROM users),
			(SELECT COUNT(*) FROM medications)
	`).Scan(&stats.Pharmacies, &stats.Users, &stats.Medications)
	return stats, err
}
