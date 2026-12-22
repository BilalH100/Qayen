package services

import (
	"context"
	"errors"

	sqlc "kayena/server/database/generated"
)

var ErrAdminOnly = errors.New("administrator access required")

type PlatformStats struct {
	Pharmacies          int64           `json:"pharmacies"`
	Users               int64           `json:"users"`
	Medications         int64           `json:"medications"`
	Orders              int64           `json:"orders"`
	MedicationAlerts    int64           `json:"medication_alerts"`
	PageViewsToday      int64           `json:"page_views_today"`
	PageViewsLast30Days int64           `json:"page_views_last_30_days"`
	DailyPageViews      []DailyPageView `json:"daily_page_views"`
}

type DailyPageView struct {
	Date  string `json:"date"`
	Views int64  `json:"views"`
}

type PlatformStatsService interface {
	Get(ctx context.Context, userID int32) (PlatformStats, error)
	RecordPageView(ctx context.Context, page string) error
}

type platformStatsService struct {
	db sqlc.DBTX
}

func NewPlatformStatsService(db sqlc.DBTX) PlatformStatsService {
	return &platformStatsService{db: db}
}

func (s *platformStatsService) Get(ctx context.Context, userID int32) (PlatformStats, error) {
	var isAdmin bool
	if err := s.db.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM users WHERE id = $1 AND user_role = 'admin'
		)
	`, userID).Scan(&isAdmin); err != nil {
		return PlatformStats{}, err
	}
	if !isAdmin {
		return PlatformStats{}, ErrAdminOnly
	}

	var stats PlatformStats
	err := s.db.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*) FROM pharmacies),
			(SELECT COUNT(*) FROM users),
			(SELECT COUNT(*) FROM medications),
			(SELECT COUNT(*) FROM pickup_reservations),
			(SELECT COUNT(*) FROM medication_alerts),
			(SELECT COALESCE(SUM(views), 0) FROM platform_page_views WHERE view_date = CURRENT_DATE),
			(SELECT COALESCE(SUM(views), 0) FROM platform_page_views WHERE view_date >= CURRENT_DATE - 29)
	`).Scan(
		&stats.Pharmacies,
		&stats.Users,
		&stats.Medications,
		&stats.Orders,
		&stats.MedicationAlerts,
		&stats.PageViewsToday,
		&stats.PageViewsLast30Days,
	)
	if err != nil {
		return PlatformStats{}, err
	}

	rows, err := s.db.Query(ctx, `
		SELECT to_char(days.day::date, 'YYYY-MM-DD'), COALESCE(views.views, 0)
		FROM generate_series(CURRENT_DATE - 29, CURRENT_DATE, interval '1 day') AS days(day)
		LEFT JOIN (
			SELECT view_date, SUM(views) AS views
			FROM platform_page_views
			WHERE view_date >= CURRENT_DATE - 29
			GROUP BY view_date
		) AS views ON views.view_date = days.day::date
		ORDER BY days.day
	`)
	if err != nil {
		return PlatformStats{}, err
	}
	defer rows.Close()
	stats.DailyPageViews = make([]DailyPageView, 0, 30)
	for rows.Next() {
		var day DailyPageView
		if err := rows.Scan(&day.Date, &day.Views); err != nil {
			return PlatformStats{}, err
		}
		stats.DailyPageViews = append(stats.DailyPageViews, day)
	}
	if err := rows.Err(); err != nil {
		return PlatformStats{}, err
	}
	return stats, nil
}

func (s *platformStatsService) RecordPageView(ctx context.Context, page string) error {
	_, err := s.db.Exec(ctx, `
		INSERT INTO platform_page_views (view_date, page, views)
		VALUES (CURRENT_DATE, $1, 1)
		ON CONFLICT (view_date, page)
		DO UPDATE SET views = platform_page_views.views + 1
	`, page)
	return err
}
