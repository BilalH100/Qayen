package routes

import (
	"kayena/server/http/handlers"
	"kayena/server/services"
	"net/http"

	"github.com/go-chi/chi/v5"
)

func UserRouter(s services.UserService) http.Handler {
	r := chi.NewRouter()
	r.Get("/id/{id}", handlers.GetUserProfileHandler(s))
	r.With(handlers.RequireAdmin(s)).Get("/list", handlers.ListAllUsersHandler(s))
	r.Post("/register", handlers.CreateUserHandler(s))
	r.Post("/login", handlers.LoginHandler(s))
	r.Patch("/me", handlers.UpdateMyProfileHandler(s))
	r.Post("/google/nonce", handlers.GoogleNonceHandler)
	r.Post("/google", handlers.GoogleLoginHandler(s))
	r.Post("/google/firebase", handlers.FirebaseGoogleLoginHandler(s))
	r.With(handlers.RequireAdmin(s)).Delete("/id/{id}", handlers.DeleteUserHandler(s))
	r.With(handlers.RequireAdmin(s)).Put("/id/{id}/role", handlers.UpdateUserRole(s))
	r.With(handlers.RequireAdmin(s)).Put("/id/{id}/assign-pharmacy", handlers.UpdateUserManagedPharmacyHandler(s))
	return r
}
