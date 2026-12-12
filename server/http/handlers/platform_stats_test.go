package handlers

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"testing"

	"kayena/server/services"
)

type platformStatsTestService struct {
	stats services.PlatformStats
	err   error
}

func (s platformStatsTestService) Get(context.Context) (services.PlatformStats, error) {
	return s.stats, s.err
}

func TestGetPlatformStatsHandlerReturnsCounts(t *testing.T) {
	handler := GetPlatformStatsHandler(platformStatsTestService{
		stats: services.PlatformStats{Pharmacies: 12, Users: 34, Medications: 56},
	})
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest("GET", "/api/v1/stats", nil))

	if response.Code != 200 {
		t.Fatalf("status = %d, want 200", response.Code)
	}

	var got services.PlatformStats
	if err := json.Unmarshal(response.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode stats response: %v", err)
	}
	want := services.PlatformStats{Pharmacies: 12, Users: 34, Medications: 56}
	if got != want {
		t.Errorf("stats = %+v, want %+v", got, want)
	}
}
