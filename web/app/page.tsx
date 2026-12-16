"use client";

import Link from "next/link"
import { MapPin, ArrowRight, Pill, User, Building2, Users, Stethoscope, Armchair } from "lucide-react"

import { PharmacyCard } from "@/components/pharmacy-card"
import { MedicationCard } from "@/components/medication-card"
import { HeroSearch } from "@/components/hero-search"
import { CategoryPill } from "@/components/category-pill"
import { useEffect, useState } from "react"
import { BASE_URL } from "@/utils/api"
import { useAutoTranslation } from "@/contexts/auto-translation-context"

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

interface Pharmacy {
  id: number;
  name: string;
  address: string;
  city: string;
}

interface PlatformStats {
  pharmacies: number;
  users: number;
  medications: number;
}

function AnimatedCount({ value, delay = 0 }: { value?: number; delay?: number }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (value === undefined) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setCount(value);
      return;
    }

    const duration = 1800;
    let frame = 0;
    let startTime: number | undefined;

    const animate = (time: number) => {
      if (startTime === undefined) startTime = time;
      const progress = Math.min((time - startTime) / duration, 1);
      const easedProgress = 1 - Math.pow(1 - progress, 3);
      setCount(Math.round(value * easedProgress));

      if (progress < 1) frame = window.requestAnimationFrame(animate);
    };

    const timeout = window.setTimeout(() => {
      frame = window.requestAnimationFrame(animate);
    }, delay);
    return () => {
      window.clearTimeout(timeout);
      window.cancelAnimationFrame(frame);
    };
  }, [value, delay]);

  return value === undefined ? "—" : count.toLocaleString();
}

export default function Home() {
  const { language } = useAutoTranslation();
  const [featuredMedications, setFeaturedMedications] = useState<Medication[]>([]);
  const [medicationsLoading, setMedicationsLoading] = useState(true);
  const [medicationsError, setMedicationsError] = useState(false);
  const [featuredPharmacies, setFeaturedPharmacies] = useState<Pharmacy[]>([]);
  const [pharmaciesLoading, setPharmaciesLoading] = useState(true);
  const [pharmaciesError, setPharmaciesError] = useState(false);
  const [platformStats, setPlatformStats] = useState<PlatformStats | null>(null);
  const [statsError, setStatsError] = useState(false);

  useEffect(() => {
    const fetchFeaturedMedications = async () => {
      const popularNames = ["Doliprane", "Augmentin", "Ventoline", "Efferalgan"];
      const results = await Promise.allSettled(popularNames.map(async (name) => {
        const response = await fetch(`${BASE_URL}/meds/search?q=${encodeURIComponent(name)}`);
        if (!response.ok) {
          throw new Error(`Medication search for ${name} failed with status ${response.status}`);
        }
        const medications: unknown = await response.json();
        if (!Array.isArray(medications)) {
          throw new Error(`Medication search for ${name} returned an invalid response`);
        }
        return medications.find((medication) =>
          medication.speciality.trim().toLowerCase() === name.toLowerCase()
          && medication.commercial_status.trim().toLowerCase().startsWith("commercial")
        );
      }));
      const failedRequests = results.filter((result) => result.status === "rejected");
      if (failedRequests.length > 0) {
        failedRequests.forEach((result) => {
          if (result.status === "rejected") console.error("Error fetching a featured medication:", result.reason);
        });
        setMedicationsError(true);
      }
      setFeaturedMedications(results.flatMap((result) =>
        result.status === "fulfilled" && result.value ? [result.value] : []
      ));
      setMedicationsLoading(false);
    };

    const fetchFeaturedPharmacies = async () => {
      try {
        const response = await fetch(`${BASE_URL}/pharmacies`);
        if (!response.ok) {
          throw new Error(`Pharmacy request failed with status ${response.status}`);
        }
        const data = await response.json();
        if (!Array.isArray(data?.pharmacies)) {
          throw new Error("Pharmacy request returned an invalid response");
        }
        const pharmacies: Pharmacy[] = data.pharmacies;
        const retailPharmacies = pharmacies.filter((pharmacy) =>
          /^pharmacie\b/i.test(pharmacy.name.trim())
          && pharmacy.city.trim() !== ""
          && !/(para|veterinaire|laboratoire|syndicat|conseil|ordre|faculte|institut)/i.test(pharmacy.name)
        );
        const selected: Pharmacy[] = [];
        const selectedCities = new Set<string>();

        for (const city of ["CASABLANCA", "MARRAKECH", "TANGER"]) {
          const pharmacy = retailPharmacies.find((item) =>
            item.city.toUpperCase().includes(city) && !selectedCities.has(item.city.toUpperCase())
          );
          if (pharmacy) {
            selected.push(pharmacy);
            selectedCities.add(pharmacy.city.toUpperCase());
          }
        }
        for (const pharmacy of retailPharmacies) {
          if (selected.length >= 3) break;
          if (!selectedCities.has(pharmacy.city.toUpperCase())) {
            selected.push(pharmacy);
            selectedCities.add(pharmacy.city.toUpperCase());
          }
        }
        setFeaturedPharmacies(selected);
      } catch (error) {
        console.error("Error fetching featured pharmacies:", error);
        setPharmaciesError(true);
      } finally {
        setPharmaciesLoading(false);
      }
    };

    void fetchFeaturedMedications().catch((error) => {
      console.error("Error fetching featured medications:", error);
      setMedicationsError(true);
      setMedicationsLoading(false);
    });
    void fetchFeaturedPharmacies();

    const fetchPlatformStats = async () => {
      try {
        const response = await fetch(`${BASE_URL}/stats`);
        if (!response.ok) {
          throw new Error(`Platform statistics request failed with status ${response.status}`);
        }
        setPlatformStats(await response.json());
      } catch (error) {
        console.error("Error fetching platform statistics:", error);
        setStatsError(true);
      }
    };

    fetchPlatformStats();
  }, []);
  return (
    <div className="flex min-h-screen flex-col">
      <section className="relative bg-gradient-to-r from-teal-50 to-blue-50 dark:from-slate-900 dark:to-slate-800">
        <div className="container mx-auto px-4 py-20 md:py-32">
          <div className="grid gap-8 md:grid-cols-2 md:gap-12 items-center">
            <div className="space-y-6">
              <h1 data-translate-ignore className="text-4xl font-bold tracking-tight text-slate-900 dark:text-white md:text-5xl lg:text-6xl">
                {language === "ar" ? (
                  <>اعثر على <span className="text-teal-600 dark:text-teal-400">الدواء المناسب</span> في <span className="text-teal-600 dark:text-teal-400">الصيدلية المناسبة</span></>
                ) : language === "fr" ? (
                  <>Trouvez le bon <span className="text-teal-600 dark:text-teal-400">médicament</span> dans la bonne <span className="text-teal-600 dark:text-teal-400">pharmacie</span></>
                ) : (
                  <>Find the right <span className="text-teal-600 dark:text-teal-400">medication</span> at the right <span className="text-teal-600 dark:text-teal-400">pharmacy</span></>
                )}
              </h1>
              <p className="text-lg text-slate-600 dark:text-slate-300 md:text-xl">
                Access thousands of medications and find nearby pharmacies with real-time availability and pricing.
              </p>
              <HeroSearch />
            </div>
            <div className="relative hidden min-h-[360px] items-center justify-center overflow-hidden rounded-3xl border border-white/80 bg-gradient-to-br from-white/90 via-teal-50/90 to-cyan-100/80 p-8 shadow-xl shadow-teal-900/10 backdrop-blur-xl md:flex dark:border-slate-700/80 dark:from-slate-900/95 dark:via-slate-900/90 dark:to-teal-950/70">
              <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-cyan-300/25 blur-3xl dark:bg-cyan-500/10" />
              <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-teal-300/25 blur-3xl dark:bg-teal-500/10" />
              <div className="relative w-full max-w-md space-y-5">
                <div className="text-center">
                  <p className="inline-flex items-center gap-2 rounded-full border border-teal-200/80 bg-white/70 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-teal-700 shadow-sm backdrop-blur dark:border-teal-800 dark:bg-slate-900/60 dark:text-teal-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
                    Live database counts
                  </p>
                  <h2 className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">Our platform in numbers</h2>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    {
                      label: "Pharmacies",
                      value: platformStats?.pharmacies,
                      icon: Building2,
                      iconStyle: "bg-sky-100 text-sky-700 dark:bg-sky-900/70 dark:text-sky-300",
                      hoverStyle: "hover:border-sky-300 hover:shadow-sky-200/70 dark:hover:border-sky-700",
                    },
                    {
                      label: "Registered users",
                      value: platformStats?.users,
                      icon: Users,
                      iconStyle: "bg-violet-100 text-violet-700 dark:bg-violet-900/70 dark:text-violet-300",
                      hoverStyle: "hover:border-violet-300 hover:shadow-violet-200/70 dark:hover:border-violet-700",
                    },
                    {
                      label: "Medications",
                      value: platformStats?.medications,
                      icon: Pill,
                      iconStyle: "bg-teal-100 text-teal-700 dark:bg-teal-900/70 dark:text-teal-300",
                      hoverStyle: "hover:border-teal-300 hover:shadow-teal-200/70 dark:hover:border-teal-700",
                    },
                    {
                      label: "Medical materials",
                      value: null,
                      icon: Stethoscope,
                      iconStyle: "bg-amber-100 text-amber-700 dark:bg-amber-900/70 dark:text-amber-300",
                      hoverStyle: "hover:border-amber-300 hover:shadow-amber-200/70 dark:hover:border-amber-700",
                      note: "Database pending",
                    },
                    {
                      label: "Medical furniture",
                      value: null,
                      icon: Armchair,
                      iconStyle: "bg-rose-100 text-rose-700 dark:bg-rose-900/70 dark:text-rose-300",
                      hoverStyle: "hover:border-rose-300 hover:shadow-rose-200/70 dark:hover:border-rose-700",
                      note: "Database pending",
                    },
                  ].map(({ label, value, icon: Icon, iconStyle, hoverStyle, note }, index) => (
                    <div key={label} className={`group flex min-h-28 flex-col justify-between rounded-2xl border border-white/90 bg-white/65 p-3.5 shadow-sm backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl dark:border-slate-700/80 dark:bg-slate-800/65 ${hoverStyle}`}>
                      <div className={`flex h-9 w-9 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3 ${iconStyle}`}>
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{label}</p>
                        <p className="text-xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
                          <AnimatedCount value={value ?? undefined} delay={index * 120} />
                        </p>
                        {note && <p className="text-[10px] text-slate-500 dark:text-slate-400">{note}</p>}
                      </div>
                    </div>
                  ))}
                </div>
                {statsError && <p role="status" className="text-center text-sm text-amber-700 dark:text-amber-300">Live statistics are temporarily unavailable.</p>}
              </div>
            </div>
          </div>
        </div>
      </section>
      <section className="py-12 bg-white dark:bg-slate-950">
        <div className="container mx-auto px-4">
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-8">Browse by Category</h2>
          <div className="flex flex-wrap gap-3">
            <CategoryPill label="Pain Relief" count={124} />
            <CategoryPill label="Antibiotics" count={86} />
            <CategoryPill label="Vitamins" count={210} />
            <CategoryPill label="Diabetes" count={75} />
            <CategoryPill label="Heart Health" count={92} />
            <CategoryPill label="Allergies" count={118} />
            <CategoryPill label="Skin Care" count={156} />
          </div>
        </div>
      </section>
      <section className="py-16 bg-slate-50 dark:bg-slate-900">
        <div className="container mx-auto px-4">
          <div className="flex justify-between items-center mb-8">
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Featured Pharmacies in Morocco</h2>
            <Link
              href="/pharmacies"
              className="text-teal-600 dark:text-teal-400 flex items-center gap-1 hover:underline"
            >
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {featuredPharmacies.map((pharmacy) => (
              <PharmacyCard
                key={pharmacy.id}
                name={pharmacy.name}
                address={pharmacy.address}
                city={pharmacy.city}
                href={`/pharmacies/${pharmacy.id}`}
              />
            ))}
            {pharmaciesLoading && Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="h-72 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
            ))}
            {!pharmaciesLoading && featuredPharmacies.length === 0 && (
              <p className="text-slate-600 dark:text-slate-300">
                {pharmaciesError ? "Pharmacies are temporarily unavailable." : "No pharmacies are currently listed."}
              </p>
            )}
          </div>
        </div>
      </section>
      <section className="py-16 bg-white dark:bg-slate-950">
        <div className="container mx-auto px-4">
          <div className="flex justify-between items-center mb-8">
            <div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Popular Moroccan Medications</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Selected from marketed medicines in Qayen’s catalog.</p>
            </div>
            <Link
              href="/medications"
              className="text-teal-600 dark:text-teal-400 flex items-center gap-1 hover:underline"
              scroll={true}
            >
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {featuredMedications.length > 0 ? (
              featuredMedications.map((medication) => (
                <MedicationCard
                  key={medication.id}
                  id={medication.id}
                  name={medication.speciality}
                  category={medication.therapeutic_class}
                  form={medication.form}
                  presentation={medication.presentation}
                  status={medication.commercial_status}
                  code={medication.code}
                />
              ))
            ) : medicationsLoading ? (
              Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="bg-slate-100 dark:bg-slate-800 rounded-lg p-6 animate-pulse">
                  <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded mb-2"></div>
                  <div className="h-6 bg-slate-200 dark:bg-slate-700 rounded mb-4"></div>
                  <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-2/3"></div>
                </div>
              ))
            ) : (
              <p className="text-slate-600 dark:text-slate-300">
                {medicationsError ? "Medications are temporarily unavailable." : "No featured medicines are currently listed in the catalog."}
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="py-16 bg-gradient-to-r from-teal-600 to-blue-600 dark:from-teal-900 dark:to-blue-900 text-white">
        <div className="container mx-auto px-4">
          <h2 className="text-3xl font-bold text-center mb-12">Why Choose Our Platform</h2>
          <div className="grid gap-8 md:grid-cols-3">
            <div className="bg-white/10 backdrop-blur-sm p-6 rounded-xl">
              <div className="bg-teal-500 dark:bg-teal-700 w-12 h-12 rounded-full flex items-center justify-center mb-4">
                <MapPin className="h-6 w-6 text-white" />
              </div>
              <h3 className="text-xl font-semibold mb-2">Locate Nearby Pharmacies</h3>
              <p className="text-white/80">
                Find pharmacies near you with real-time availability of medications you need.
              </p>
            </div>
            <div className="bg-white/10 backdrop-blur-sm p-6 rounded-xl">
              <div className="bg-teal-500 dark:bg-teal-700 w-12 h-12 rounded-full flex items-center justify-center mb-4">
                <Pill className="h-6 w-6 text-white" />
              </div>
              <h3 className="text-xl font-semibold mb-2">Medication Information</h3>
              <p className="text-white/80">
                Access detailed information about medications, including usage, side effects, and alternatives.
              </p>
            </div>
            <div className="bg-white/10 backdrop-blur-sm p-6 rounded-xl">
              <div className="bg-teal-500 dark:bg-teal-700 w-12 h-12 rounded-full flex items-center justify-center mb-4">
                <User className="h-6 w-6 text-white" />
              </div>
              <h3 className="text-xl font-semibold mb-2">Personalized Experience</h3>
              <p className="text-white/80">
                Get personalized recommendations based on your medication history and preferences.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
