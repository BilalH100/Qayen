package handlers

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"kayena/server/models"
	"kayena/server/utils"

	"github.com/jackc/pgx/v5"
)

type adminRoleLookupFunc func(context.Context, int32) (*models.User, error)

func (lookup adminRoleLookupFunc) GetUserProfile(ctx context.Context, id int32) (*models.User, error) {
	return lookup(ctx, id)
}

func TestRequireAdminChecksCurrentRole(t *testing.T) {
	t.Setenv("JWT_SECRECT", "admin-guard-test-secret")
	token, err := utils.GenerateJWT(models.User{ID: 42})
	if err != nil {
		t.Fatal(err)
	}

	next := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})
	tests := []struct {
		name       string
		role       models.Role
		lookupErr  error
		withToken  bool
		wantStatus int
	}{
		{name: "unauthenticated", wantStatus: http.StatusUnauthorized},
		{name: "regular user", role: models.Regular, withToken: true, wantStatus: http.StatusForbidden},
		{name: "administrator", role: models.Admin, withToken: true, wantStatus: http.StatusNoContent},
		{name: "deleted user", lookupErr: pgx.ErrNoRows, withToken: true, wantStatus: http.StatusUnauthorized},
		{name: "role lookup failure", lookupErr: errors.New("database unavailable"), withToken: true, wantStatus: http.StatusInternalServerError},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			lookup := adminRoleLookupFunc(func(_ context.Context, id int32) (*models.User, error) {
				if id != 42 {
					t.Errorf("looked up user id %d, want 42", id)
				}
				if test.lookupErr != nil {
					return nil, test.lookupErr
				}
				return &models.User{ID: id, Role: test.role}, nil
			})
			request := httptest.NewRequest(http.MethodGet, "/admin", nil)
			if test.withToken {
				request.Header.Set("Authorization", "Bearer "+token)
			}
			response := httptest.NewRecorder()
			RequireAdmin(lookup)(next).ServeHTTP(response, request)
			if response.Code != test.wantStatus {
				t.Fatalf("status = %d, want %d", response.Code, test.wantStatus)
			}
		})
	}
}
