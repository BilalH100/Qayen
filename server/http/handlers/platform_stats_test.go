package handlers

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"kayena/server/models"
	"kayena/server/services"
	"kayena/server/utils"
)

type platformStatsTestService struct {
	stats       services.PlatformStats
	err         error
	userID      int32
	pageViewed  string
	recordError error
}

func (s *platformStatsTestService) Get(_ context.Context, userID int32) (services.PlatformStats, error) {
	s.userID = userID
	return s.stats, s.err
}

func (s *platformStatsTestService) RecordPageView(_ context.Context, page string) error {
	s.pageViewed = page
	return s.recordError
}

func adminStatsRequest(t *testing.T, userID int32) *http.Request {
	t.Helper()
	t.Setenv("JWT_SECRECT", "platform-stats-test-secret")
	token, err := utils.GenerateJWT(models.User{ID: userID})
	if err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest("GET", "/api/v1/stats", nil)
	request.Header.Set("Authorization", "Bearer "+token)
	return request
}

func TestGetPlatformStatsHandlerReturnsCounts(t *testing.T) {
	service := &platformStatsTestService{
		stats: services.PlatformStats{Pharmacies: 12, Users: 34, Medications: 56, Orders: 78},
	}
	handler := GetPlatformStatsHandler(service)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, adminStatsRequest(t, 7))

	if response.Code != 200 {
		t.Fatalf("status = %d, want 200", response.Code)
	}

	var got services.PlatformStats
	if err := json.Unmarshal(response.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode stats response: %v", err)
	}
	want := services.PlatformStats{Pharmacies: 12, Users: 34, Medications: 56, Orders: 78}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("stats = %+v, want %+v", got, want)
	}
	if service.userID != 7 {
		t.Errorf("service user id = %d, want 7", service.userID)
	}
	if response.Header().Get("Cache-Control") != "no-store" {
		t.Errorf("cache-control = %q, want no-store", response.Header().Get("Cache-Control"))
	}
}

func TestGetPlatformStatsRequiresAuthenticatedAdmin(t *testing.T) {
	t.Setenv("JWT_SECRECT", "platform-stats-test-secret")
	service := &platformStatsTestService{err: services.ErrAdminOnly}
	handler := GetPlatformStatsHandler(service)

	unauthenticated := httptest.NewRecorder()
	handler.ServeHTTP(unauthenticated, httptest.NewRequest("GET", "/api/v1/stats", nil))
	if unauthenticated.Code != 401 {
		t.Fatalf("unauthenticated status = %d, want 401", unauthenticated.Code)
	}

	forbidden := httptest.NewRecorder()
	handler.ServeHTTP(forbidden, adminStatsRequest(t, 8))
	if forbidden.Code != 403 {
		t.Fatalf("non-admin status = %d, want 403", forbidden.Code)
	}
}

func TestRecordPageViewNormalizesRoutesAndRejectsPrivatePaths(t *testing.T) {
	service := &platformStatsTestService{}
	handler := RecordPageViewHandler(service)

	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest("POST", "/api/v1/stats/page-view",
		strings.NewReader(`{"path":"/pharmacies/123"}`)))
	if response.Code != 204 {
		t.Fatalf("status = %d, want 204", response.Code)
	}
	if service.pageViewed != "/pharmacies/:item" {
		t.Fatalf("recorded page = %q, want normalized pharmacy route", service.pageViewed)
	}

	privateResponse := httptest.NewRecorder()
	handler.ServeHTTP(privateResponse, httptest.NewRequest("POST", "/api/v1/stats/page-view",
		strings.NewReader(`{"path":"/admin"}`)))
	if privateResponse.Code != 400 {
		t.Fatalf("private page status = %d, want 400", privateResponse.Code)
	}
	if service.pageViewed != "/pharmacies/:item" {
		t.Fatalf("private page was recorded as %q", service.pageViewed)
	}
}
