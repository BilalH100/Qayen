package handlers

import (
	"encoding/json"
	"errors"
	"fmt"
	httpx "kayena/server/http"
	"kayena/server/models"
	"kayena/server/schemas"
	"kayena/server/services"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
)

type GetClosestResponse struct {
	Distance float64          `json:"distance"`
	Pharmacy schemas.Pharmacy `json:"pharmacy"`
}

func GetAllPharmaciesHandler(s services.PharmacyService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		res, err := s.GetAllService(r.Context())
		if err != nil {
			fmt.Println("error getting all pharmacies:", err)
			httpx.RespondWithError(w, httpx.ErrInternal)
			return
		}
		pharmacies := make(map[string][]models.Pharmacy)
		pharmacies["pharmacies"] = res
		httpx.RespondWithJSON(w, http.StatusOK, pharmacies)
	}
}

type AssistantPharmacySearchResponse struct {
	Medications []models.AssistantMedicationMatch `json:"medications"`
	Pharmacies  []models.AssistantPharmacyResult  `json:"pharmacies"`
}

func SearchAssistantPharmaciesHandler(s services.PharmacyService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		query := strings.TrimSpace(r.URL.Query().Get("q"))
		if len(query) > 500 {
			httpx.RespondWithJSON(w, http.StatusBadRequest, schemas.Message{Message: "Search query is too long"})
			return
		}
		city := strings.TrimSpace(r.URL.Query().Get("city"))
		if len(city) > 200 {
			httpx.RespondWithJSON(w, http.StatusBadRequest, schemas.Message{Message: "City is too long"})
			return
		}

		var latitude, longitude *float64
		latValue, lonValue := r.URL.Query().Get("lat"), r.URL.Query().Get("lon")
		if (latValue == "") != (lonValue == "") {
			httpx.RespondWithJSON(w, http.StatusBadRequest, schemas.Message{Message: "Both latitude and longitude are required"})
			return
		}
		if latValue != "" {
			lat, err := strconv.ParseFloat(latValue, 64)
			if err != nil || lat < -90 || lat > 90 {
				httpx.RespondWithJSON(w, http.StatusBadRequest, schemas.Message{Message: "Latitude must be between -90 and 90"})
				return
			}
			lon, err := strconv.ParseFloat(lonValue, 64)
			if err != nil || lon < -180 || lon > 180 {
				httpx.RespondWithJSON(w, http.StatusBadRequest, schemas.Message{Message: "Longitude must be between -180 and 180"})
				return
			}
			latitude, longitude = &lat, &lon
		}

		limit := int64(8)
		if limitValue := r.URL.Query().Get("limit"); limitValue != "" {
			parsed, err := strconv.ParseInt(limitValue, 10, 32)
			if err != nil || parsed < 1 || parsed > 20 {
				httpx.RespondWithJSON(w, http.StatusBadRequest, schemas.Message{Message: "Limit must be between 1 and 20"})
				return
			}
			limit = parsed
		}

		medications, pharmacies, err := s.SearchAssistantService(r.Context(), query, city, latitude, longitude, int32(limit))
		if err != nil {
			fmt.Println("assistant pharmacy search failed:", err)
			httpx.RespondWithError(w, httpx.ErrInternal)
			return
		}
		httpx.RespondWithJSON(w, http.StatusOK, AssistantPharmacySearchResponse{
			Medications: medications,
			Pharmacies:  pharmacies,
		})
	}
}

func GetClosestPharmacyHandler(s services.PharmacyService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		idstr := r.URL.Query().Get("id")
		if idstr == "" {
			fmt.Println("missing medication id")
			httpx.RespondWithError(w, httpx.ErrBadRequest)
			return
		}
		long := r.URL.Query().Get("longitude")
		if long == "" {
			fmt.Println("missing longitude")
			httpx.RespondWithError(w, httpx.ErrBadRequest)
			return
		}
		lat := r.URL.Query().Get("latitude")
		if lat == "" {
			fmt.Println("missing latitude")
			httpx.RespondWithError(w, httpx.ErrBadRequest)
			return
		}
		id, err := strconv.Atoi(idstr)
		if err != nil {
			httpx.RespondWithError(w, httpx.ErrInternal)
			return
		}
		distance, pharmacy, err := s.GetClosestService(r.Context(), schemas.Coordinates{
			Long: long,
			Lat:  lat,
		}, int32(id))
		if err != nil {
			fmt.Println("error getting closest pharmacy:", err)
			httpx.RespondWithError(w, httpx.ErrInternal)
			return
		}
		if distance == nil || pharmacy == nil {
			fmt.Println("no pharmacy found with this medication")
			httpx.RespondWithError(w, fmt.Errorf("no pharmacy found with this medication"))
			return
		}
		httpx.RespondWithJSON(w, http.StatusOK, GetClosestResponse{
			Distance: *distance,
			Pharmacy: *pharmacy,
		})
	}
}

func GetPharmacyDetailsHandler(s services.PharmacyService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		idStr := chi.URLParam(r, "id")
		if idStr == "" {
			httpx.RespondWithError(w, fmt.Errorf("id cannot be empty"))
			return
		}
		id, err := strconv.Atoi(idStr)
		if err != nil {
			httpx.RespondWithError(w, fmt.Errorf("error parsing id string"))
			return
		}
		res, err := s.GetByIdService(r.Context(), int32(id))
		if err != nil {
			httpx.RespondWithError(w, fmt.Errorf("internal server error"))
			return
		}
		pharmacy := make(map[string]schemas.Pharmacy)
		pharmacy["pharmacy"] = *res
		httpx.RespondWithJSON(w, http.StatusOK, pharmacy)
	}
}

// UpdatePharmacyHandler updates pharmacy contact details and its selected map pin.
func UpdatePharmacyHandler(s services.PharmacyService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		idStr := chi.URLParam(r, "id")
		id, err := strconv.Atoi(idStr)
		if err != nil {
			httpx.RespondWithError(w, fmt.Errorf("error parsing id string"))
			return
		}

		var body schemas.Pharmacy
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			httpx.RespondWithError(w, fmt.Errorf("invalid request body"))
			return
		}

		res, err := s.UpdateService(r.Context(), int32(id), &body)
		if err != nil {
			if errors.Is(err, services.ErrInvalidPharmacyLocation) {
				httpx.RespondWithJSON(w, http.StatusBadRequest, schemas.Message{Message: err.Error()})
				return
			}
			httpx.RespondWithError(w, fmt.Errorf("internal server error"))
			return
		}

		pharmacy := make(map[string]schemas.Pharmacy)
		pharmacy["pharmacy"] = *res
		httpx.RespondWithJSON(w, http.StatusOK, pharmacy)
	}
}

// ListPharmacyStockHandler returns everything a pharmacy currently has on hand.
func ListPharmacyStockHandler(s services.PharmacyService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		idStr := chi.URLParam(r, "id")
		id, err := strconv.Atoi(idStr)
		if err != nil {
			httpx.RespondWithError(w, fmt.Errorf("invalid pharmacy id"))
			return
		}
		items, err := s.ListStockService(r.Context(), int32(id))
		if err != nil {
			fmt.Println("error listing stock:", err)
			httpx.RespondWithError(w, httpx.ErrInternal)
			return
		}
		httpx.RespondWithJSON(w, http.StatusOK, map[string]interface{}{
			"success": true,
			"data":    items,
		})
	}
}

type upsertStockRequest struct {
	MedicationID int32 `json:"medication_id"`
	Quantity     int32 `json:"quantity"`
}

// UpsertPharmacyStockHandler adds a medication to a pharmacy's stock, or updates the quantity if it's already there.
func UpsertPharmacyStockHandler(s services.PharmacyService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		idStr := chi.URLParam(r, "id")
		id, err := strconv.Atoi(idStr)
		if err != nil {
			httpx.RespondWithError(w, fmt.Errorf("invalid pharmacy id"))
			return
		}

		var req upsertStockRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			httpx.RespondWithError(w, fmt.Errorf("invalid request body"))
			return
		}
		if req.MedicationID <= 0 {
			httpx.RespondWithError(w, fmt.Errorf("medication_id is required"))
			return
		}
		if req.Quantity < 0 {
			httpx.RespondWithError(w, fmt.Errorf("quantity cannot be negative"))
			return
		}

		item, err := s.UpsertStockService(r.Context(), int32(id), req.MedicationID, req.Quantity)
		if err != nil {
			fmt.Println("error upserting stock:", err)
			httpx.RespondWithError(w, httpx.ErrInternal)
			return
		}
		httpx.RespondWithJSON(w, http.StatusOK, map[string]interface{}{
			"success": true,
			"data":    item,
		})
	}
}

// DeletePharmacyStockHandler removes one medication from a pharmacy's stock.
func DeletePharmacyStockHandler(s services.PharmacyService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		idStr := chi.URLParam(r, "id")
		id, err := strconv.Atoi(idStr)
		if err != nil {
			httpx.RespondWithError(w, fmt.Errorf("invalid pharmacy id"))
			return
		}
		medIdStr := chi.URLParam(r, "medId")
		medId, err := strconv.Atoi(medIdStr)
		if err != nil {
			httpx.RespondWithError(w, fmt.Errorf("invalid medication id"))
			return
		}
		if err := s.DeleteStockService(r.Context(), int32(id), int32(medId)); err != nil {
			fmt.Println("error deleting stock:", err)
			httpx.RespondWithError(w, httpx.ErrInternal)
			return
		}
		httpx.RespondWithJSON(w, http.StatusOK, map[string]interface{}{"success": true})
	}
}
