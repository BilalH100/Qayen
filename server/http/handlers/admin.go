package handlers

import (
	"context"
	"errors"
	httpx "kayena/server/http"
	"kayena/server/models"
	"log"
	"net/http"

	"github.com/jackc/pgx/v5"
)

type AdminRoleLookup interface {
	GetUserProfile(ctx context.Context, id int32) (*models.User, error)
}

func RequireAdmin(users AdminRoleLookup) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			userID, ok := pickupUser(w, r)
			if !ok {
				return
			}
			user, err := users.GetUserProfile(r.Context(), userID)
			if errors.Is(err, pgx.ErrNoRows) {
				httpx.RespondWithError(w, httpx.ErrUnauthorized)
				return
			}
			if err != nil {
				log.Printf("admin access role lookup failed: %v", err)
				httpx.RespondWithError(w, httpx.ErrInternal)
				return
			}
			if user.Role != models.Admin {
				httpx.RespondWithError(w, httpx.ErrForbidden)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
