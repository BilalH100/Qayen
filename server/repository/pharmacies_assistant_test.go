package repository

import (
	"reflect"
	"testing"

	"kayena/server/models"
)

func TestAssistantSearchTermsNormalizeFrenchAndKeepSearchTerms(t *testing.T) {
	got := assistantSearchTerms("Où trouver Doliplrane à Rabat, près de moi ?")
	want := []string{"doliplrane", "rabat"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("assistantSearchTerms() = %v, want %v", got, want)
	}
}

func TestAssistantSearchTermsDropGenericEnglishAndFrenchWords(t *testing.T) {
	got := assistantSearchTerms("What pharmacies are near me in Rabat?")
	want := []string{"rabat"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("assistantSearchTerms() = %v, want %v", got, want)
	}
}

func TestAssistantSearchTermsKeepOnlyMedicineNameFromAvailabilityQuestion(t *testing.T) {
	got := assistantSearchTerms("Do you guys have Doliprane?")
	want := []string{"doliprane"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("assistantSearchTerms() = %v, want %v", got, want)
	}
}

func TestAssistantSearchTermsDropMedicationReferenceWordsFromFollowUp(t *testing.T) {
	got := assistantSearchTerms("Do you have Doliprane? Where can I find this medication?")
	want := []string{"doliprane"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("assistantSearchTerms() = %v, want %v", got, want)
	}
}

func TestAssistantSearchTermsDropFrenchExistenceQuestionWords(t *testing.T) {
	got := assistantSearchTerms("Quelle pharmacies existent t ilss ?")
	if len(got) != 0 {
		t.Fatalf("assistantSearchTerms() = %v, want no search terms", got)
	}
}

func TestAssistantStockMedicationIDsIncludeTiedVariantsOfBestMatchOnly(t *testing.T) {
	medications := []models.AssistantMedicationMatch{
		{ID: 536, Name: "Doliprane", ActiveSubstance: "Paracetamol", MatchScore: 100},
		{ID: 535, Name: "Doliprane", ActiveSubstance: "Paracetamol", MatchScore: 100},
		{ID: 100, Name: "Atacand", ActiveSubstance: "Candesartan", MatchScore: 100},
		{ID: 537, Name: "Doliprane", ActiveSubstance: "Paracetamol", MatchScore: 80},
	}
	got := assistantStockMedicationIDs(medications)
	want := []int32{536, 535}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("assistantStockMedicationIDs() = %v, want %v", got, want)
	}
}
