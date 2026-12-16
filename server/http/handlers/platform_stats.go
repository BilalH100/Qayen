package handlers

import (
	httpx "kayena/server/http"
	"kayena/server/services"
	"net/http"
)

func GetPlatformStatsHandler(s services.PlatformStatsService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		stats, err := s.Get(r.Context())
		if err != nil {
			httpx.RespondWithError(w, httpx.ErrInternal)
			return
		}
		httpx.RespondWithJSON(w, http.StatusOK, stats)
	}
}
