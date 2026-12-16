package repository

import (
	"context"
	"fmt"
	"math"
	"strconv"
	"strings"
	"unicode"

	sqlc "kayena/server/database/generated"
	"kayena/server/models"
	"kayena/server/schemas"
	"kayena/server/utils"

	"github.com/jackc/pgx/v5/pgtype"
)

type PharmacyRepository interface {
	GetById(ctx context.Context, id int32) (*schemas.Pharmacy, error)
	Create(ctx context.Context, p *schemas.Pharmacy) error
	Update(ctx context.Context, id int32, p *schemas.Pharmacy) (*schemas.Pharmacy, error)
	GetClosest(ctx context.Context, c schemas.Coordinates, medId int32) (*float64, *schemas.Pharmacy, error)
	GetAll(ctx context.Context) ([]models.Pharmacy, error)
	SearchForAssistant(ctx context.Context, query, city string, latitude, longitude *float64, limit int32) ([]models.AssistantMedicationMatch, []models.AssistantPharmacyResult, error)
	ListStock(ctx context.Context, pharmacyId int32) ([]models.StockItem, error)
	UpsertStock(ctx context.Context, pharmacyId, medicationId, quantity int32) (*models.StockItem, error)
	DeleteStock(ctx context.Context, pharmacyId, medicationId int32) error
}

var assistantSearchStopWords = map[string]struct{}{
	"a": {}, "au": {}, "aux": {}, "avec": {}, "ce": {}, "ces": {}, "comment": {}, "dans": {},
	"de": {}, "des": {}, "du": {}, "elle": {}, "en": {}, "est": {}, "et": {}, "la": {}, "le": {},
	"les": {}, "ma": {}, "mes": {}, "mon": {}, "ou": {}, "par": {}, "pour": {}, "que": {}, "qui": {},
	"quelle": {}, "quelles": {}, "existe": {}, "existent": {}, "y": {}, "il": {}, "ils": {}, "ilss": {}, "t": {}, "appelle": {},
	"appele": {}, "appelee": {}, "nommee": {},
	"quoi": {}, "sur": {}, "un": {}, "une": {}, "vos": {}, "votre": {}, "qayen": {}, "health": {},
	"tech": {}, "pharmacie": {}, "pharmacies": {}, "medicament": {}, "medicaments": {},
	"medication": {}, "medications": {}, "medicine": {}, "medicines": {}, "drug": {}, "drugs": {},
	"disponible": {}, "disponibilite": {}, "trouver": {}, "cherche": {}, "chercher": {}, "recherche": {},
	"pres": {}, "proche": {}, "proches": {}, "ville": {}, "quartier": {}, "ouest": {},
	"where": {}, "what": {}, "are": {}, "do": {}, "does": {}, "you": {}, "guys": {}, "have": {}, "has": {}, "can": {}, "find": {}, "looking": {},
	"near": {}, "nearby": {}, "closest": {}, "around": {}, "the": {}, "for": {}, "from": {},
	"my": {}, "me": {}, "moi": {}, "in": {}, "is": {}, "this": {}, "that": {}, "any": {}, "please": {}, "available": {}, "availability": {},
}

var assistantSearchAccentReplacer = strings.NewReplacer(
	"à", "a", "â", "a", "ä", "a", "ç", "c", "é", "e", "è", "e", "ê", "e", "ë", "e",
	"î", "i", "ï", "i", "ô", "o", "ö", "o", "ù", "u", "û", "u", "ü", "u", "ÿ", "y",
)

func assistantSearchTerms(query string) []string {
	terms := make([]string, 0, 12)
	seen := make(map[string]struct{})
	for _, field := range strings.FieldsFunc(strings.ToLower(query), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsNumber(r)
	}) {
		field = assistantSearchAccentReplacer.Replace(field)
		if len([]rune(field)) < 2 {
			continue
		}
		if _, stopWord := assistantSearchStopWords[field]; stopWord {
			continue
		}
		if _, exists := seen[field]; exists {
			continue
		}
		seen[field] = struct{}{}
		terms = append(terms, field)
		if len(terms) == 12 {
			break
		}
	}
	return terms
}

func assistantStockMedicationIDs(medications []models.AssistantMedicationMatch) []int32 {
	if len(medications) == 0 {
		return []int32{}
	}

	bestMatch := medications[0]
	ids := make([]int32, 0, len(medications))
	seen := make(map[int32]struct{})
	for _, medication := range medications {
		if medication.MatchScore != bestMatch.MatchScore ||
			!strings.EqualFold(strings.TrimSpace(medication.Name), strings.TrimSpace(bestMatch.Name)) ||
			!strings.EqualFold(strings.TrimSpace(medication.ActiveSubstance), strings.TrimSpace(bestMatch.ActiveSubstance)) {
			continue
		}
		if _, exists := seen[medication.ID]; exists {
			continue
		}
		seen[medication.ID] = struct{}{}
		ids = append(ids, medication.ID)
	}
	return ids
}

func (s *sqlcPharmacyRepo) SearchForAssistant(
	ctx context.Context,
	query string,
	city string,
	latitude, longitude *float64,
	limit int32,
) ([]models.AssistantMedicationMatch, []models.AssistantPharmacyResult, error) {
	if limit < 1 || limit > 20 {
		limit = 8
	}

	terms := assistantSearchTerms(query)
	medications := make([]models.AssistantMedicationMatch, 0)
	if len(terms) > 0 {
		rows, err := s.db.Query(ctx, `
			WITH query_terms AS (
				SELECT unnest($1::text[]) AS term
			),
			medication_scores AS (
				SELECT m.id,
				       SUM(CASE
				         WHEN translate(lower(m.speciality), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ',
				                        'aaaaaaceeeeiiiinooooouuuuyy') = qt.term THEN 100
				         WHEN translate(lower(m.speciality), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ',
				                        'aaaaaaceeeeiiiinooooouuuuyy') ~ ('(^|[^[:alnum:]])' || qt.term || '($|[^[:alnum:]])') THEN 80
				         WHEN translate(lower(concat_ws(' ', m.active_substance, m.presentation)),
				                        'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ',
				                        'aaaaaaceeeeiiiinooooouuuuyy') ~ ('(^|[^[:alnum:]])' || qt.term || '($|[^[:alnum:]])') THEN 60
				         WHEN m.code ILIKE '%' || qt.term || '%' THEN 40
				         WHEN translate(lower(concat_ws(' ', m.speciality, m.active_substance, m.presentation)),
				                        'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ',
				                        'aaaaaaceeeeiiiinooooouuuuyy') LIKE '%' || qt.term || '%' THEN 20
				         WHEN left(translate(lower(m.speciality), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ',
				                             'aaaaaaceeeeiiiinooooouuuuyy'), LEAST(length(qt.term), 4)) = left(qt.term, LEAST(length(qt.term), 4)) THEN 1
				         ELSE 0
				       END) AS match_score
				FROM medications m
				CROSS JOIN query_terms qt
				GROUP BY m.id
			)
			SELECT m.id, COALESCE(m.speciality, ''), COALESCE(m.active_substance, ''), COALESCE(m.code, ''),
			       ms.match_score
			FROM medications m
			JOIN medication_scores ms ON ms.id = m.id
			WHERE ms.match_score > 0
			ORDER BY ms.match_score DESC, m.speciality
			LIMIT 8
		`, terms)
		if err != nil {
			return nil, nil, wrap(err, "assistant medication search failed")
		}
		for rows.Next() {
			var medication models.AssistantMedicationMatch
			var score int64
			if err := rows.Scan(&medication.ID, &medication.Name, &medication.ActiveSubstance, &medication.Code, &score); err != nil {
				rows.Close()
				return nil, nil, wrap(err, "assistant medication result scan failed")
			}
			medication.MatchScore = int32(score)
			medications = append(medications, medication)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return nil, nil, wrap(err, "assistant medication result iteration failed")
		}
		rows.Close()
	}

	hasLocation := latitude != nil && longitude != nil &&
		!math.IsNaN(*latitude) && !math.IsNaN(*longitude) &&
		*latitude >= -90 && *latitude <= 90 && *longitude >= -180 && *longitude <= 180
	var lat, lon float64
	if hasLocation {
		lat, lon = *latitude, *longitude
	}
	medicationIDs := assistantStockMedicationIDs(medications)

	rows, err := s.db.Query(ctx, `
		WITH query_terms AS (
			SELECT unnest($1::text[]) AS term
		),
		pharmacy_matches AS (
			SELECT p.id,
			       COUNT(DISTINCT qt.term) FILTER (
			         WHERE translate(lower(concat_ws(' ', p.name, p.city, p.address)),
			                         'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ',
			                         'aaaaaaceeeeiiiinooooouuuuyy') LIKE '%' || qt.term || '%'
			       ) AS match_score
			FROM pharmacies p
			LEFT JOIN query_terms qt ON true
			WHERE p.name ILIKE 'pharmacie %'
			   OR EXISTS (
			     SELECT 1
			     FROM query_terms name_term
			     WHERE translate(lower(p.name), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ',
			                     'aaaaaaceeeeiiiinooooouuuuyy') LIKE '%' || name_term.term || '%'
			   )
			GROUP BY p.id
		),
		pharmacy_stock AS (
			SELECT pharmacy_id,
			       BOOL_OR(quantity > 0) AS has_stock,
			       COUNT(DISTINCT medication_id)::integer AS reported_variants,
			       SUM(quantity)::integer AS quantity
			FROM stock
			WHERE medication_id = ANY($4::integer[])
			GROUP BY pharmacy_id
		)
		SELECT p.id, COALESCE(p.name, ''), COALESCE(p.address, ''), COALESCE(p.city, ''), COALESCE(p.phone, ''),
		       CASE WHEN $2::boolean AND p.latitude IS NOT NULL AND p.longitude IS NOT NULL THEN
		         6371 * 2 * asin(sqrt(
		           power(sin(radians(p.latitude - $5) / 2), 2) +
		           cos(radians($5)) * cos(radians(p.latitude)) *
		           power(sin(radians(p.longitude - $6) / 2), 2)
		         ))
		       ELSE NULL END AS distance_km,
		       CASE
		         WHEN cardinality($4::integer[]) = 0 THEN ''
		         WHEN ps.pharmacy_id IS NULL THEN 'unknown'
		         WHEN ps.has_stock THEN 'available'
		         WHEN ps.reported_variants = cardinality($4::integer[]) THEN 'unavailable'
		         ELSE 'unknown'
		       END AS availability_status,
		       CASE WHEN cardinality($4::integer[]) > 1 THEN NULL ELSE ps.quantity END AS quantity,
		       pm.match_score
		FROM pharmacies p
		JOIN pharmacy_matches pm ON pm.id = p.id
		LEFT JOIN pharmacy_stock ps ON ps.pharmacy_id = p.id
		WHERE
		  (
		    ($2::boolean AND p.latitude IS NOT NULL AND p.longitude IS NOT NULL)
		    OR pm.match_score > 0
		    OR cardinality($1::text[]) = 0
		    OR (
		      cardinality($4::integer[]) > 0
		      AND (btrim($7::text) <> '' OR ps.pharmacy_id IS NOT NULL)
		    )
		  )
		  AND (
		    NOT $2::boolean
		    OR (
		      p.latitude IS NOT NULL AND p.longitude IS NOT NULL
		      AND 6371 * 2 * asin(sqrt(
		        power(sin(radians(p.latitude - $5) / 2), 2) +
		        cos(radians($5)) * cos(radians(p.latitude)) *
		        power(sin(radians(p.longitude - $6) / 2), 2)
		      )) <= 30
		    )
		  )
		  AND (
		    btrim($7::text) = ''
		    OR lower(btrim(p.city)) = lower(btrim($7::text))
		  )
		ORDER BY
		  CASE WHEN cardinality($4::integer[]) > 0 AND ps.has_stock THEN 0 ELSE 1 END,
		  CASE WHEN $2::boolean THEN
		    CASE WHEN p.latitude IS NOT NULL AND p.longitude IS NOT NULL THEN
		      6371 * 2 * asin(sqrt(
		        power(sin(radians(p.latitude - $5) / 2), 2) +
		        cos(radians($5)) * cos(radians(p.latitude)) *
		        power(sin(radians(p.longitude - $6) / 2), 2)
		      ))
		    ELSE 1e9 END
		  ELSE 0 END,
		  pm.match_score DESC,
		  p.name
		LIMIT $3
	`, terms, hasLocation, limit, medicationIDs, lat, lon, city)
	if err != nil {
		return nil, nil, wrap(err, "assistant pharmacy search failed")
	}
	defer rows.Close()

	pharmacies := make([]models.AssistantPharmacyResult, 0, limit)
	for rows.Next() {
		var pharmacy models.AssistantPharmacyResult
		var distance pgtype.Float8
		var status string
		var quantity pgtype.Int4
		var matchScore int64
		if err := rows.Scan(
			&pharmacy.ID, &pharmacy.Name, &pharmacy.Address, &pharmacy.City, &pharmacy.Phone,
			&distance, &status, &quantity, &matchScore,
		); err != nil {
			return nil, nil, wrap(err, "assistant pharmacy result scan failed")
		}
		if distance.Valid {
			km := distance.Float64
			pharmacy.DistanceKM = &km
		}
		pharmacy.AvailabilityStatus = status
		if quantity.Valid {
			count := quantity.Int32
			pharmacy.Quantity = &count
		}
		pharmacies = append(pharmacies, pharmacy)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, wrap(err, "assistant pharmacy result iteration failed")
	}
	return medications, pharmacies, nil
}

type sqlcPharmacyRepo struct {
	queries *sqlc.Queries
	db      sqlc.DBTX
}

func NewPharmacyRepo(db sqlc.DBTX) PharmacyRepository {
	return &sqlcPharmacyRepo{
		queries: sqlc.New(db),
		db:      db,
	}
}

func (s *sqlcPharmacyRepo) GetById(ctx context.Context, id int32) (*schemas.Pharmacy, error) {
	res, err := s.queries.GetPharmacyByID(ctx, id)
	if err != nil {
		return nil, wrap(err, "")
	}

	result := &schemas.Pharmacy{
		Id:        res.ID,
		Name:      res.Name,
		City:      res.City,
		Latitude:  utils.Float8ToString(res.Latitude),
		Longitude: utils.Float8ToString(res.Longitude),
		Address:   res.Address,
		Phone:     res.Phone,
	}
	var exists bool
	if err = s.db.QueryRow(ctx, `SELECT to_regclass('pharmacy_address_evidence') IS NOT NULL`).Scan(&exists); err != nil {
		return nil, err
	}
	if exists {
		// Do not attach obsolete evidence after a pharmacist changes an address.
		if err = s.db.QueryRow(ctx, `SELECT COALESCE((SELECT source_url FROM pharmacy_address_evidence WHERE pharmacy_id=$1 AND address=$2 ORDER BY applied_at DESC,id DESC LIMIT 1),'')`, id, res.Address).Scan(&result.AddressSourceURL); err != nil {
			return nil, err
		}
	}
	if err = s.db.QueryRow(ctx, `SELECT to_regclass('pharmacy_location_evidence') IS NOT NULL`).Scan(&exists); err != nil {
		return nil, err
	}
	if exists {
		if err = s.db.QueryRow(ctx, `SELECT COALESCE((SELECT source_url FROM pharmacy_location_evidence WHERE pharmacy_id=$1 AND latitude=$2 AND longitude=$3 AND matched_address=$4 ORDER BY applied_at DESC,id DESC LIMIT 1),'')`, id, res.Latitude, res.Longitude, res.Address).Scan(&result.LocationSourceURL); err != nil {
			return nil, err
		}
	}
	return result, nil
}

func (s *sqlcPharmacyRepo) Create(ctx context.Context, p *schemas.Pharmacy) error {
	lat, err := utils.StringToFloat8(p.Latitude)
	if err != nil {
		return wrap(err, "")
	}
	lon, err := utils.StringToFloat8(p.Longitude)
	if err != nil {
		return wrap(err, "")
	}
	_, err = s.queries.CreatePharmacy(ctx, sqlc.CreatePharmacyParams{
		Name:      p.Name,
		Address:   p.Address,
		Latitude:  lat,
		Longitude: lon,
		City:      p.City,
		Phone:     p.Phone,
	})
	if err != nil {
		return wrap(err, "")
	}
	return nil
}

func (s *sqlcPharmacyRepo) Update(ctx context.Context, id int32, p *schemas.Pharmacy) (*schemas.Pharmacy, error) {
	// Keep existing coordinates for older clients; update only an explicit pair.
	current, err := s.queries.GetPharmacyByID(ctx, id)
	if err != nil {
		return nil, wrap(err, "")
	}
	latitude, longitude := current.Latitude, current.Longitude
	if p.Latitude != "" && p.Longitude != "" {
		latitude, err = utils.StringToFloat8(p.Latitude)
		if err != nil {
			return nil, wrap(err, "invalid latitude")
		}
		longitude, err = utils.StringToFloat8(p.Longitude)
		if err != nil {
			return nil, wrap(err, "invalid longitude")
		}
	}

	res, err := s.queries.UpdatePharmacy(ctx, sqlc.UpdatePharmacyParams{
		ID:        id,
		Name:      p.Name,
		Address:   p.Address,
		Latitude:  latitude,
		Longitude: longitude,
		City:      p.City,
		Phone:     p.Phone,
	})
	if err != nil {
		return nil, wrap(err, "")
	}

	return &schemas.Pharmacy{
		Id:        res.ID,
		Name:      res.Name,
		City:      res.City,
		Latitude:  utils.Float8ToString(res.Latitude),
		Longitude: utils.Float8ToString(res.Longitude),
		Address:   res.Address,
		Phone:     res.Phone,
	}, nil
}

func (s *sqlcPharmacyRepo) GetClosest(ctx context.Context, c schemas.Coordinates, medId int32) (*float64, *schemas.Pharmacy, error) {
	lat, err := strconv.ParseFloat(c.Lat, 64)
	if err != nil {
		return nil, nil, wrap(err, "invalid latitude format")
	}
	lon, err := strconv.ParseFloat(c.Long, 64)
	if err != nil {
		return nil, nil, wrap(err, "invalid longitude format")
	}
	res, err := s.queries.GetClosestPharmacyWithMedication(ctx, sqlc.GetClosestPharmacyWithMedicationParams{
		Radians:      lat,
		Radians_2:    lon,
		MedicationID: utils.Int32ToPgInt4(medId),
	})
	if err != nil {
		return nil, nil, wrap(err, "failed to find closest pharmacy")
	}

	distance := res.DistanceKm
	pharmacy := &schemas.Pharmacy{
		Id:        res.ID,
		Name:      res.Name,
		City:      res.City,
		Latitude:  utils.Float8ToString(res.Latitude),
		Longitude: utils.Float8ToString(res.Longitude),
		Address:   res.Address,
		Phone:     res.Phone,
	}

	return &distance, pharmacy, nil
}

func (s *sqlcPharmacyRepo) GetAll(ctx context.Context) ([]models.Pharmacy, error) {
	res, err := s.queries.ListPharmacies(ctx)
	if err != nil {
		return nil, wrap(err, "")
	}

	pharmacies := make([]models.Pharmacy, len(res))
	for i, pharmacy := range res {
		pharmacies[i] = models.Pharmacy{
			ID:        pharmacy.ID,
			Name:      pharmacy.Name,
			City:      pharmacy.City,
			Latitude:  utils.Float8ToString(pharmacy.Latitude),
			Longitude: utils.Float8ToString(pharmacy.Longitude),
			Address:   pharmacy.Address,
			Phone:     pharmacy.Phone,
		}
	}

	return pharmacies, nil
}

func wrap(err error, m string) error {
	if m == "" {
		return fmt.Errorf("Repo : %w", err)
	}
	return fmt.Errorf("Repo : %s %w", m, err)
}

// ListStock returns everything a pharmacy currently has in stock, joined with medication names.
func (s *sqlcPharmacyRepo) ListStock(ctx context.Context, pharmacyId int32) ([]models.StockItem, error) {
	res, err := s.queries.ListStockByPharmacy(ctx, utils.Int32ToPgInt4(pharmacyId))
	if err != nil {
		return nil, wrap(err, "failed to list stock")
	}

	items := make([]models.StockItem, len(res))
	for i, row := range res {
		items[i] = models.StockItem{
			ID:           row.ID,
			PharmacyID:   pharmacyId,
			MedicationID: row.MedicationID.Int32,
			Quantity:     row.Quantity,
			Speciality:   row.Speciality,
			UpdatedAt:    row.UpdatedAt.Time,
		}
	}
	return items, nil
}

// UpsertStock adds a new stock entry, or updates the quantity if one already exists for this pharmacy+medication.
func (s *sqlcPharmacyRepo) UpsertStock(ctx context.Context, pharmacyId, medicationId, quantity int32) (*models.StockItem, error) {
	existing, err := s.queries.GetStock(ctx, sqlc.GetStockParams{
		PharmacyID:   utils.Int32ToPgInt4(pharmacyId),
		MedicationID: utils.Int32ToPgInt4(medicationId),
	})
	if err == nil {
		updated, err := s.queries.UpdateStockQuantity(ctx, sqlc.UpdateStockQuantityParams{
			PharmacyID:   utils.Int32ToPgInt4(pharmacyId),
			MedicationID: utils.Int32ToPgInt4(medicationId),
			Quantity:     quantity,
		})
		if err != nil {
			return nil, wrap(err, "failed to update stock")
		}
		return &models.StockItem{
			ID:           updated.ID,
			PharmacyID:   pharmacyId,
			MedicationID: medicationId,
			Quantity:     updated.Quantity,
		}, nil
	}
	_ = existing

	created, err := s.queries.CreateStock(ctx, sqlc.CreateStockParams{
		PharmacyID:   utils.Int32ToPgInt4(pharmacyId),
		MedicationID: utils.Int32ToPgInt4(medicationId),
		Quantity:     quantity,
	})
	if err != nil {
		return nil, wrap(err, "failed to create stock")
	}
	return &models.StockItem{
		ID:           created.ID,
		PharmacyID:   pharmacyId,
		MedicationID: medicationId,
		Quantity:     created.Quantity,
	}, nil
}

// DeleteStock removes a medication from a pharmacy's stock entirely.
func (s *sqlcPharmacyRepo) DeleteStock(ctx context.Context, pharmacyId, medicationId int32) error {
	err := s.queries.DeleteStockEntry(ctx, sqlc.DeleteStockEntryParams{
		PharmacyID:   utils.Int32ToPgInt4(pharmacyId),
		MedicationID: utils.Int32ToPgInt4(medicationId),
	})
	if err != nil {
		return wrap(err, "failed to delete stock")
	}
	return nil
}
