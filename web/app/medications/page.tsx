"use client";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MedicationCard } from "@/components/medication-card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import axios from "axios";
import { BASE_URL } from "@/utils/api";
import { normalizeSearchText } from "@/utils/search";
import React, { useCallback, useEffect, useMemo, useState } from "react";

interface Medication {
  id: number;
  status: string;
  commercial_status: string;
  speciality: string;
  dosage: string;
  form: string;
  presentation: string;
  pp: string;
  active_substance: string;
  therapeutic_class: string;
  epi: string;
  ppv: string;
  ph: string;
  code: string;
  tva: string;
  created_at: string;
  pfht: string;
  description: string;
  common_sd: string[];
  serious_sd: string[];
  general_info: string[];
}

export default function MedicationsPage() {
  const [allMeds, setAllMeds] = useState<Medication[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState("relevance");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [categories, setCategories] = useState<string[]>([]);
  const itemsPerPage = 20;

  const filteredMeds = useMemo(() => {
    const search = normalizeSearchText(searchTerm);
    const category = normalizeSearchText(selectedCategory === "all" ? "" : selectedCategory);
    const filtered = allMeds.filter((medication) => {
      const matchesSearch = !search || [
        medication.speciality,
        medication.active_substance,
        medication.therapeutic_class,
        medication.dosage,
        medication.form,
        medication.presentation,
        medication.code,
      ].some((value) => normalizeSearchText(value).includes(search));
      const matchesCategory = !category
        || normalizeSearchText(medication.therapeutic_class).includes(category);
      return matchesSearch && matchesCategory;
    });

    if (sortBy === "name-asc") {
      filtered.sort((a, b) => a.speciality.localeCompare(b.speciality));
    } else if (sortBy === "name-desc") {
      filtered.sort((a, b) => b.speciality.localeCompare(a.speciality));
    }

    return filtered;
  }, [allMeds, searchTerm, selectedCategory, sortBy]);
  const totalPages = Math.max(1, Math.ceil(filteredMeds.length / itemsPerPage));
  const meds = filteredMeds.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const fetchAllMedications = useCallback(async () => {
    try {
      const response = await axios.get(`${BASE_URL}/meds/all?offset=0&limit=10000`);
      if (!Array.isArray(response.data)) {
        throw new Error("Medication request returned an invalid response");
      }
      setAllMeds(response.data);
    } catch (error) {
      console.error("Error fetching medications:", error);
      setLoadError("Failed to load medications.");
    } finally {
      setLoading(false);
    }
  }, []);

  const handleCategoryChange = (category: string) => {
    setSelectedCategory(category);
    setCurrentPage(1);
  };

  const handleSortChange = (sort: string) => {
    setSortBy(sort);
    setCurrentPage(1);
  };

  const fetchCategories = useCallback(async () => {
    try {
      const response = await axios.get(`${BASE_URL}/meds/categories/all`);
      if (Array.isArray(response.data)) {
        setCategories(response.data.map((c: { id: number; name: string }) => c.name));
      }
    } catch (error) {
      console.error("Error fetching categories:", error);
    }
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void fetchAllMedications();
    void fetchCategories();
  }, [fetchAllMedications, fetchCategories]);

  const handlePageChange = (page: number) => {
    if (page >= 1 && page <= totalPages && page !== currentPage) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      setCurrentPage(page);
    }
  };

  const handleSearchInput = (value: string) => {
    setSearchTerm(value);
    setCurrentPage(1);
  };

  const generatePageNumbers = () => {
    const pages = [];
    const maxVisiblePages = 5;

    if (totalPages <= maxVisiblePages) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      let startPage = Math.max(1, currentPage - 2);
      let endPage = Math.min(totalPages, startPage + maxVisiblePages - 1);

      if (endPage - startPage < maxVisiblePages - 1) {
        startPage = Math.max(1, endPage - maxVisiblePages + 1);
      }

      for (let i = startPage; i <= endPage; i++) {
        pages.push(i);
      }
    }

    return pages;
  };

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold mb-6">Medications</h1>
      <div className="flex flex-col md:flex-row gap-4 mb-8">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Search medications..."
            className="pl-10"
            value={searchTerm}
            onChange={(e) => handleSearchInput(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <Select value={selectedCategory} onValueChange={handleCategoryChange}>
            <SelectTrigger className="w-[220px]">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              {categories.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sortBy} onValueChange={handleSortChange}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="relevance">Relevance</SelectItem>
              <SelectItem value="name-asc">Name: A to Z</SelectItem>
              <SelectItem value="name-desc">Name: Z to A</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      
      <div className="flex flex-wrap gap-3 mb-8">
        {searchTerm ? (
          <div className="flex items-center gap-2 px-3 py-1 bg-teal-100 text-teal-800 rounded-full text-sm">
            Searching for: "{searchTerm}"
            <button
              onClick={() => {
                setSearchTerm("");
                setCurrentPage(1);
              }}
              className="ml-1 text-teal-600 hover:text-teal-800"
            >
              ✕
            </button>
          </div>
        ) : selectedCategory !== "all" ? (
          <div className="flex items-center gap-2 px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-sm">
            Category: {selectedCategory}
            <button
              onClick={() => handleCategoryChange("all")}
              className="ml-1 text-blue-600 hover:text-blue-800"
            >
              ✕
            </button>
          </div>
        ) : null}
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {loading ? (
          Array.from({ length: 8 }).map((_, index) => (
            <div
              key={index}
              className="bg-gray-200 animate-pulse rounded-lg h-64"
            ></div>
          ))
        ) : loadError ? (
          <div className="col-span-full text-center py-12">
            <p className="text-red-600">{loadError}</p>
          </div>
        ) : meds.length > 0 ? (
          meds.map((med) => (
            <MedicationCard
              key={med.id}
              id={med.id}
              name={med.speciality}
              category={med.therapeutic_class}
              form={med.form}
              presentation={med.presentation}
              status={med.status}
              code={med.code}
            />
          ))
        ) : (
          <div className="col-span-full text-center py-12">
            <p className="text-slate-500">No medications found</p>
          </div>
        )}
      </div>

      {/* Pagination */}
      <div className="flex justify-center mt-12">
        <nav className="flex items-center gap-1">
          <Button 
            variant="outline" 
            size="icon" 
            disabled={currentPage === 1 || loading}
            onClick={() => handlePageChange(currentPage - 1)}
          >
            &lt;
          </Button>
          
          {generatePageNumbers().map((pageNum) => (
            <Button
              key={pageNum}
              variant="outline"
              size="icon"
              className={currentPage === pageNum ? "bg-teal-600 text-white" : ""}
              onClick={() => handlePageChange(pageNum)}
              disabled={loading}
            >
              {pageNum}
            </Button>
          ))}
          
          <Button 
            variant="outline" 
            size="icon"
            disabled={currentPage === totalPages || loading}
            onClick={() => handlePageChange(currentPage + 1)}
          >
            &gt;
          </Button>
        </nav>
      </div>

      {/* Page Info */}
      <div className="text-center mt-4 text-sm text-slate-600">
        {searchTerm ? (
          <>
            Page {currentPage} of {totalPages} • Showing {meds?.length || 0} of {filteredMeds?.length || 0} search results
          </>
        ) : (
          <>
            Page {currentPage} of {totalPages} • Showing {meds?.length || 0} medications
          </>
        )}
      </div>
    </div>
  );
}
