package handlers

import (
	"encoding/json"
	"errors"
	httpx "kayena/server/http"
	"kayena/server/services"
	"net/http"
	"strings"
)

func GetPlatformStatsHandler(s services.PlatformStatsService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID, ok := pickupUser(w, r)
		if !ok {
			return
		}
		stats, err := s.Get(r.Context(), userID)
		if err != nil {
			if errors.Is(err, services.ErrAdminOnly) {
				httpx.RespondWithError(w, httpx.ErrForbidden)
				return
			}
			httpx.RespondWithError(w, httpx.ErrInternal)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		httpx.RespondWithJSON(w, http.StatusOK, stats)
	}
}

func RecordPageViewHandler(s services.PlatformStatsService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, 512)
		var body struct {
			Path string `json:"path"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			httpx.RespondWithError(w, httpx.ErrBadRequest)
			return
		}
		page, ok := normalizeTrackedPage(body.Path)
		if !ok {
			httpx.RespondWithError(w, httpx.ErrBadRequest)
			return
		}
		if err := s.RecordPageView(r.Context(), page); err != nil {
			httpx.RespondWithError(w, httpx.ErrInternal)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func normalizeTrackedPage(path string) (string, bool) {
	if path == "/" {
		return path, true
	}
	if !strings.HasPrefix(path, "/") || strings.ContainsAny(path, "?#") {
		return "", false
	}
	parts := strings.Split(strings.Trim(path, "/"), "/")
	if len(parts) == 1 {
		switch parts[0] {
		case "about", "contact", "search", "search-alerts", "medications",
			"pharmacies", "medical-materials", "parapharmacies", "supplies-accessories",
			"pharmacy":
			return "/" + parts[0], true
		}
	}
	if len(parts) == 2 && (parts[0] == "medications" || parts[0] == "pharmacies") {
		return "/" + parts[0] + "/:item", true
	}
	return "", false
}
