"use client";

import { PickupRequests } from "@/components/pickup-requests";
import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Activity,
  BadgeCheck,
  Boxes,
  MapPin,
  Loader2,
  Edit3,
  Save,
  X,
  Bell,
  CheckCircle,
  User,
  Pill,
  Trash2,
  Plus,
  Store,
} from "lucide-react";
import { BASE_URL } from "@/utils/api";
import { useAuth } from "@/contexts/auth-context";
import { toast } from "sonner";

const LocationMapPicker = dynamic(
  () => import("@/components/location-picker-map").then((module) => module.LocationMapPicker),
  { ssr: false },
);

function coordinateValue(value: string | number | null | undefined): string {
  return value !== null && value !== undefined && String(value).trim() !== "" && Number.isFinite(Number(value))
    ? String(value)
    : "";
}

const pharmacyDashboardCardClass =
  "overflow-hidden rounded-2xl border-slate-200/80 bg-white/90 shadow-sm transition-all duration-200 hover:border-teal-200 hover:shadow-lg hover:shadow-teal-950/5 dark:border-slate-700 dark:bg-slate-900/85 dark:hover:border-teal-800";

interface Pharmacy {
  id: number;
  name: string;
  address: string;
  phone: string;
  latitude: number | string;
  longitude: number | string;
  city: string;
}

interface Alert {
  id: number;
  medication_name: string;
  active_substance: string;
  customer_name: string;
  customer_distance_km: number;
  already_responded: boolean;
  created_at: string;
  expires_at: string;
}

interface StockItem {
  id: number;
  pharmacy_id: number;
  medication_id: number;
  speciality: string;
  quantity: number;
  updated_at: string;
}

interface MedicationSearchResult {
  id: number;
  speciality: string;
  active_substance: string;
  dosage: string;
  form: string;
}

export default function PharmacistDashboard() {
  const { user, isAuthenticated, isLoading } = useAuth();

  // Pharmacy state
  const [pharmacy, setPharmacy] = useState<Pharmacy | null>(null);
  const [loading, setLoading] = useState(true);

  // Editing state
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    name: "",
    address: "",
    phone: "",
    city: "",
    latitude: "",
    longitude: "",
  });
  const [updating, setUpdating] = useState(false);

  // Alerts state
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [alertsLoading, setAlertsLoading] = useState(false);
  const [confirmingAlert, setConfirmingAlert] = useState<number | null>(null);

  // Stock state
  const [stock, setStock] = useState<StockItem[]>([]);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockSearchTerm, setStockSearchTerm] = useState("");
  const [stockSearchResults, setStockSearchResults] = useState<
    MedicationSearchResult[]
  >([]);
  const [stockSelectedMed, setStockSelectedMed] =
    useState<MedicationSearchResult | null>(null);
  const [stockQuantity, setStockQuantity] = useState("");
  const [addingStock, setAddingStock] = useState(false);

  useEffect(() => {
    if (!isLoading && isAuthenticated && user?.managed_pharmacy) {
      fetchPharmacyInfo();
    } else if (!isLoading && isAuthenticated) {
      setLoading(false);
    }
  }, [isAuthenticated, isLoading, user]);

  useEffect(() => {
    if (!pharmacy) return;

    // Load the latest data immediately when the pharmacy changes.
    fetchAlerts(true);
    fetchStock(true);

    // Keep the dashboard synchronized while another user/session changes
    // the pharmacy data. This removes the need to manually refresh the page.
    const interval = window.setInterval(() => {
      fetchAlerts(false);
      fetchStock(false);
    }, 2000);

    return () => window.clearInterval(interval);
  }, [pharmacy]);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      searchMedicationsForStock(stockSearchTerm);
    }, 300);
    return () => clearTimeout(timeoutId);
  }, [stockSearchTerm]);

  const searchMedicationsForStock = async (term: string) => {
    if (term.length < 2) {
      setStockSearchResults([]);
      return;
    }
    try {
      const response = await fetch(
        `${BASE_URL}/meds/search?q=${encodeURIComponent(term)}`,
      );
      const data = await response.json();
      if (Array.isArray(data)) {
        setStockSearchResults(data.slice(0, 8));
      }
    } catch (error) {
      console.error("Error searching medications:", error);
    }
  };

  const fetchStock = async (showLoader = false) => {
    if (!pharmacy) return;
    if (showLoader) setStockLoading(true);
    try {
      const response = await fetch(
        `${BASE_URL}/pharmacies/id/${pharmacy.id}/stock`,
        { cache: "no-store" },
      );
      if (response.ok) {
        const data = await response.json();
        setStock(data.data || []);
      }
    } catch (error) {
      console.error("Error fetching stock:", error);
    } finally {
      if (showLoader) setStockLoading(false);
    }
  };

  const addStock = async () => {
    if (!pharmacy || !stockSelectedMed) return;
    const quantity = parseInt(stockQuantity, 10);
    if (!/^\d+$/.test(stockQuantity.trim()) || !Number.isSafeInteger(quantity) || quantity < 0 || quantity > 2147483647) {
      toast.error("Enter a valid quantity");
      return;
    }
    setAddingStock(true);
    try {
      const response = await fetch(
        `${BASE_URL}/pharmacies/id/${pharmacy.id}/stock`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            medication_id: stockSelectedMed.id,
            quantity,
          }),
        },
      );
      if (response.ok) {
        toast.success(`${stockSelectedMed.speciality} added to your stock`);
        setStockSelectedMed(null);
        setStockSearchTerm("");
        setStockSearchResults([]);
        setStockQuantity("");
        fetchStock(false);
      } else {
        throw new Error("Failed to add stock");
      }
    } catch (error) {
      console.error("Error adding stock:", error);
      toast.error("Failed to add medication to stock");
    } finally {
      setAddingStock(false);
    }
  };

  const removeStock = async (medicationId: number) => {
    if (!pharmacy) return;
    try {
      const response = await fetch(
        `${BASE_URL}/pharmacies/id/${pharmacy.id}/stock/${medicationId}`,
        { method: "DELETE" },
      );
      if (response.ok) {
        setStock(stock.filter((item) => item.medication_id !== medicationId));
        toast.success("Removed from stock");
      } else {
        throw new Error("Failed to remove stock");
      }
    } catch (error) {
      console.error("Error removing stock:", error);
      toast.error("Failed to remove medication from stock");
    }
  };

  const fetchPharmacyInfo = async () => {
    setLoading(true);
    try {
      const response = await fetch(
        `${BASE_URL}/pharmacies/id/${user?.managed_pharmacy}`,
      );
      if (response.ok) {
        const data = await response.json();
        setPharmacy(data.pharmacy);
        setEditForm({
          name: data.pharmacy.name,
          address: data.pharmacy.address,
          phone: data.pharmacy.phone,
          city: data.pharmacy.city,
          latitude: coordinateValue(data.pharmacy.latitude),
          longitude: coordinateValue(data.pharmacy.longitude),
        });
      } else {
        console.error("Failed to fetch pharmacy details");
      }
    } catch (error) {
      console.error("Error fetching pharmacy:", error);
    } finally {
      setLoading(false);
    }
  };

  // Update edit form when pharmacy data changes
  useEffect(() => {
    if (pharmacy) {
      setEditForm({
        name: pharmacy.name,
        address: pharmacy.address,
        phone: pharmacy.phone,
        city: pharmacy.city,
        latitude: coordinateValue(pharmacy.latitude),
        longitude: coordinateValue(pharmacy.longitude),
      });
    }
  }, [pharmacy]);

  const fetchAlerts = async (showLoader = false) => {
    if (!pharmacy) return;
    if (showLoader) setAlertsLoading(true);
    try {
      const response = await fetch(
        `${BASE_URL}/pharmacy/${pharmacy.id}/dashboard`,
        { cache: "no-store" },
      );
      if (response.ok) {
        const data = await response.json();
        setAlerts(data.data?.pending_alerts || []);
      }
    } catch (error) {
      console.error("Error fetching alerts:", error);
    } finally {
      if (showLoader) setAlertsLoading(false);
    }
  };

  const handleEditSubmit = async () => {
    if (!pharmacy) return;

    const latitude = Number(editForm.latitude);
    const longitude = Number(editForm.longitude);
    if (
      !editForm.name.trim() || !editForm.address.trim() || !editForm.city.trim() ||
      !editForm.latitude.trim() || !editForm.longitude.trim() ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180
    ) {
      toast.error("Enter your pharmacy name, exact address, city, and a valid map location.");
      return;
    }

    setUpdating(true);
    try {
      const response = await fetch(`${BASE_URL}/pharmacies/id/${pharmacy.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(editForm),
      });

      if (response.ok) {
        const updatedPharmacy = await response.json();
        setPharmacy(updatedPharmacy.pharmacy);
        setIsEditing(false);
        toast.success("Pharmacy information updated successfully");
      } else {
        throw new Error("Failed to update pharmacy");
      }
    } catch (error) {
      console.error("Error updating pharmacy:", error);
      toast.error("Failed to update pharmacy information");
    } finally {
      setUpdating(false);
    }
  };

  const confirmAlertAvailability = async (
    alertId: number,
    status: "available" | "unavailable",
  ) => {
    if (!pharmacy) return;
    setConfirmingAlert(alertId);
    try {
      const response = await fetch(`${BASE_URL}/alerts/${alertId}/response`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          pharmacy_id: pharmacy.id,
          response_type: status,
        }),
      });

      if (response.ok) {
        setAlerts(
          alerts.map((alert) =>
            alert.id === alertId
              ? { ...alert, already_responded: true }
              : alert,
          ),
        );
        toast.success(`Alert marked as ${status}`);
      } else {
        throw new Error("Failed to confirm alert");
      }
    } catch (error) {
      console.error("Error confirming alert:", error);
      toast.error("Failed to update alert status");
    } finally {
      setConfirmingAlert(null);
    }
  };

  if (isLoading || loading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center bg-gradient-to-br from-slate-50 via-white to-teal-50/60 dark:from-slate-950 dark:via-slate-900 dark:to-teal-950/20">
        <div className="flex items-center gap-3 rounded-2xl border border-teal-100 bg-white/80 px-5 py-4 text-slate-600 shadow-sm dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300">
          <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
          <p className="text-sm font-medium">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center bg-gradient-to-br from-slate-50 via-white to-teal-50/60 p-4 dark:from-slate-950 dark:via-slate-900 dark:to-teal-950/20">
        <Card className="w-full max-w-md rounded-2xl border-slate-200 shadow-lg dark:border-slate-700">
          <CardContent className="pt-6">
            <div className="text-center">
              <h2 className="text-xl font-semibold mb-2">
                Authentication Required
              </h2>
              <p className="text-slate-600 dark:text-slate-300 mb-4">
                Please sign in to access the pharmacy dashboard
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!pharmacy) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center bg-gradient-to-br from-slate-50 via-white to-teal-50/60 p-4 dark:from-slate-950 dark:via-slate-900 dark:to-teal-950/20">
        <Card className="w-full max-w-md rounded-2xl border-slate-200 shadow-lg dark:border-slate-700">
          <CardContent className="pt-6">
            <div className="text-center">
              <h2 className="text-xl font-semibold mb-2 text-amber-600">
                No Pharmacy Assigned
              </h2>
              <p className="text-slate-600 dark:text-slate-300 mb-4">
                You don't have a pharmacy assigned to your account. Please
                contact an administrator.
              </p>
              <Button
                onClick={() => window.location.reload()}
                variant="outline"
              >
                Retry
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-teal-50/60 dark:from-slate-950 dark:via-slate-900 dark:to-teal-950/20">
      <div className="container mx-auto max-w-7xl space-y-8 px-4 py-8 md:px-6 md:py-10">
        {pharmacy && <PickupRequests pharmacyId={pharmacy.id} />}
        {/* Header */}
        <div className="relative overflow-hidden rounded-3xl border border-teal-100 bg-gradient-to-r from-teal-50 via-white to-cyan-50 p-6 shadow-sm dark:border-slate-700 dark:from-slate-900 dark:via-slate-900 dark:to-teal-950/40 sm:p-8">
          <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-20 h-56 w-56 rounded-full bg-teal-300/20 blur-3xl dark:bg-teal-500/10" />
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-lg shadow-teal-900/15">
                <Store className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-teal-700 dark:text-teal-300">
                  Qayen pharmacy workspace
                </p>
                <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white md:text-4xl">
                  Pharmacy Dashboard
                </h1>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  Manage {pharmacy.name} and respond to medication requests.
                </p>
              </div>
            </div>
            <Badge className="w-fit rounded-full border border-teal-200 bg-white/75 px-3 py-2 text-sm font-medium text-teal-800 shadow-sm hover:bg-white dark:border-teal-800 dark:bg-slate-900/70 dark:text-teal-200 dark:hover:bg-slate-900">
              <MapPin className="me-2 h-4 w-4" aria-hidden="true" />
              {pharmacy.city || "Pharmacy"}
            </Badge>
          </div>
        </div>

        <section aria-labelledby="pharmacy-overview-title">
          <div className="mb-4">
            <h2 id="pharmacy-overview-title" className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Today at a glance
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              A quick overview of your pharmacy requests and stock.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className={`${pharmacyDashboardCardClass} group`}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Medication alerts</CardTitle>
                <div className="rounded-xl bg-teal-50 p-2 text-teal-700 transition-colors group-hover:bg-teal-100 dark:bg-teal-950/70 dark:text-teal-300 dark:group-hover:bg-teal-900/70">
                  <Bell className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{alerts.length}</div>
                <p className="mt-1 text-xs text-muted-foreground">Requests received</p>
              </CardContent>
            </Card>
            <Card className={`${pharmacyDashboardCardClass} group`}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Awaiting response</CardTitle>
                <div className="rounded-xl bg-amber-50 p-2 text-amber-700 transition-colors group-hover:bg-amber-100 dark:bg-amber-950/70 dark:text-amber-300 dark:group-hover:bg-amber-900/70">
                  <Activity className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{alerts.filter((alert) => !alert.already_responded).length}</div>
                <p className="mt-1 text-xs text-muted-foreground">Need your attention</p>
              </CardContent>
            </Card>
            <Card className={`${pharmacyDashboardCardClass} group`}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Responded</CardTitle>
                <div className="rounded-xl bg-emerald-50 p-2 text-emerald-700 transition-colors group-hover:bg-emerald-100 dark:bg-emerald-950/70 dark:text-emerald-300 dark:group-hover:bg-emerald-900/70">
                  <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{alerts.filter((alert) => alert.already_responded).length}</div>
                <p className="mt-1 text-xs text-muted-foreground">Requests handled</p>
              </CardContent>
            </Card>
            <Card className={`${pharmacyDashboardCardClass} group`}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Stock items</CardTitle>
                <div className="rounded-xl bg-cyan-50 p-2 text-cyan-700 transition-colors group-hover:bg-cyan-100 dark:bg-cyan-950/70 dark:text-cyan-300 dark:group-hover:bg-cyan-900/70">
                  <Boxes className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{stock.length}</div>
                <p className="mt-1 text-xs text-muted-foreground">Medications listed</p>
              </CardContent>
            </Card>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Pharmacy Information */}
          <div className="lg:col-span-2">
            <Card className={pharmacyDashboardCardClass}>
              <CardHeader className="border-b border-slate-100 bg-slate-50/70 px-6 py-5 dark:border-slate-800 dark:bg-slate-950/30">
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2">
                    <MapPin className="h-5 w-5 text-teal-600" />
                    Pharmacy Information
                  </CardTitle>
                  {!isEditing ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setIsEditing(true)}
                    >
                      <Edit3 className="h-4 w-4 mr-2" />
                      Edit
                    </Button>
                  ) : (
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setIsEditing(false);
                          setEditForm({
                            name: pharmacy.name,
                            address: pharmacy.address,
                            phone: pharmacy.phone,
                            city: pharmacy.city,
                            latitude: coordinateValue(pharmacy.latitude),
                            longitude: coordinateValue(pharmacy.longitude),
                          });
                        }}
                      >
                        <X className="h-4 w-4 mr-2" />
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        onClick={handleEditSubmit}
                        disabled={updating}
                        className="bg-teal-600 hover:bg-teal-700"
                      >
                        {updating ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                          <Save className="h-4 w-4 mr-2" />
                        )}
                        Save
                      </Button>
                    </div>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {isEditing ? (
                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="name">Pharmacy Name</Label>
                      <Input
                        id="name"
                        value={editForm.name}
                        onChange={(e) =>
                          setEditForm({ ...editForm, name: e.target.value })
                        }
                        placeholder="Enter pharmacy name"
                      />
                    </div>
                    <div>
                      <Label htmlFor="address">Address</Label>
                      <Input
                        id="address"
                        value={editForm.address}
                        onChange={(e) =>
                          setEditForm({ ...editForm, address: e.target.value })
                        }
                        placeholder="Enter address"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label htmlFor="city">City</Label>
                        <Input
                          id="city"
                          value={editForm.city}
                          onChange={(e) =>
                            setEditForm({ ...editForm, city: e.target.value })
                          }
                          placeholder="Enter city"
                        />
                      </div>
                      <div>
                        <Label htmlFor="phone">Phone</Label>
                        <Input
                          id="phone"
                          value={editForm.phone}
                          onChange={(e) =>
                            setEditForm({ ...editForm, phone: e.target.value })
                          }
                          placeholder="Enter phone number"
                        />
                      </div>
                    </div>
                    <div className="space-y-3">
                      <Label>Pharmacy map location</Label>
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        Check your exact address and place the pin at your pharmacy entrance. This location is used for nearby alerts.
                      </p>
                      <LocationMapPicker
                        initialLat={editForm.latitude && Number.isFinite(Number(editForm.latitude)) && Math.abs(Number(editForm.latitude)) <= 90 ? Number(editForm.latitude) : 34.0209}
                        initialLng={editForm.longitude && Number.isFinite(Number(editForm.longitude)) && Math.abs(Number(editForm.longitude)) <= 180 ? Number(editForm.longitude) : -6.8416}
                        onLocationPicked={(latitude, longitude) => setEditForm((current) => ({
                          ...current, latitude: latitude.toFixed(6), longitude: longitude.toFixed(6),
                        }))}
                      />
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <Label htmlFor="pharmacy-latitude">Latitude</Label>
                          <Input id="pharmacy-latitude" type="number" min={-90} max={90} step="any" dir="ltr" value={editForm.latitude} onChange={(event) => setEditForm({ ...editForm, latitude: event.target.value })} />
                        </div>
                        <div>
                          <Label htmlFor="pharmacy-longitude">Longitude</Label>
                          <Input id="pharmacy-longitude" type="number" min={-180} max={180} step="any" dir="ltr" value={editForm.longitude} onChange={(event) => setEditForm({ ...editForm, longitude: event.target.value })} />
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <h3 className="font-semibold text-lg flex items-center gap-2">
                        {pharmacy.name}
                      </h3>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">
                          Address
                        </p>
                        <p className="font-medium">{pharmacy.address}</p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">
                          City
                        </p>
                        <p className="font-medium">{pharmacy.city}</p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">
                          Phone
                        </p>
                        <p className="font-medium">{pharmacy.phone}</p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">
                          Pharmacy map location
                        </p>
                        <p className="font-medium" dir="ltr">
                          {coordinateValue(pharmacy.latitude) && coordinateValue(pharmacy.longitude)
                            ? `${coordinateValue(pharmacy.latitude)}, ${coordinateValue(pharmacy.longitude)}`
                            : "Location not set"}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Quick Stats */}
          <div>
            <Card className={pharmacyDashboardCardClass}>
              <CardHeader className="border-b border-slate-100 bg-slate-50/70 px-6 py-5 dark:border-slate-800 dark:bg-slate-950/30">
                <CardTitle className="text-lg">Alert Summary</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-600 dark:text-slate-300">
                      Awaiting Response
                    </span>
                    <Badge
                      variant="outline"
                      className="bg-yellow-50 text-yellow-700 border-yellow-200"
                    >
                      {alerts.filter((a) => !a.already_responded).length}
                    </Badge>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-600 dark:text-slate-300">
                      Responded
                    </span>
                    <Badge
                      variant="outline"
                      className="bg-green-50 text-green-700 border-green-200"
                    >
                      {alerts.filter((a) => a.already_responded).length}
                    </Badge>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* My Stock */}
        <Card className={`${pharmacyDashboardCardClass} mt-0`}>
          <CardHeader className="border-b border-slate-100 bg-slate-50/70 px-6 py-5 dark:border-slate-800 dark:bg-slate-950/30">
            <CardTitle className="flex items-center gap-2">
              <Pill className="h-5 w-5 text-teal-600" />
              My Stock ({stock.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Only medications listed here will match when a patient sends an
              alert — add what your pharmacy actually carries.
            </p>

            <div className="space-y-3 rounded-xl border border-teal-100 bg-teal-50/40 p-4 dark:border-teal-900/60 dark:bg-teal-950/20">
              <Label>Add a medication to your stock</Label>
              <Input
                placeholder="Search medication name..."
                value={stockSearchTerm}
                onChange={(e) => {
                  setStockSearchTerm(e.target.value);
                  setStockSelectedMed(null);
                }}
              />
              {stockSearchResults.length > 0 && !stockSelectedMed && (
                <div className="border rounded-md divide-y max-h-56 overflow-y-auto">
                  {stockSearchResults.map((med) => (
                    <div
                      key={med.id}
                      className="cursor-pointer p-3 text-sm transition-colors hover:bg-teal-50 dark:hover:bg-teal-950/40"
                      onClick={() => {
                        setStockSelectedMed(med);
                        setStockSearchTerm(med.speciality);
                        setStockSearchResults([]);
                      }}
                    >
                      <div className="font-medium">{med.speciality}</div>
                      <div className="text-xs text-slate-500">
                        {med.active_substance} • {med.dosage} • {med.form}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {stockSelectedMed && (
                <div className="flex items-end gap-2">
                  <div className="w-32">
                    <Label htmlFor="stock-qty">Quantity</Label>
                    <Input
                      id="stock-qty"
                      type="number"
                      min="0"
                      value={stockQuantity}
                      onChange={(e) => setStockQuantity(e.target.value)}
                    />
                  </div>
                  <Button onClick={addStock} disabled={addingStock}>
                    {addingStock ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <>
                        <Plus className="h-4 w-4 mr-1" />
                        Add
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>

            {stockLoading ? (
              <div className="flex items-center justify-center py-6">
                <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
              </div>
            ) : stock.length > 0 ? (
              <div className="divide-y overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                {stock.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between p-3 transition-colors hover:bg-teal-50/60 dark:hover:bg-teal-950/30"
                  >
                    <div>
                      <div className="font-medium">{item.speciality}</div>
                      <div className="text-xs text-slate-500">
                        Quantity: {item.quantity}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-red-600 hover:bg-red-50"
                      onClick={() => removeStock(item.medication_id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-400 text-center py-4">
                No stock added yet — search above to add your first
                medication.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Medication Alerts */}
        <Card className={`${pharmacyDashboardCardClass} mt-0`}>
          <CardHeader className="border-b border-slate-100 bg-slate-50/70 px-6 py-5 dark:border-slate-800 dark:bg-slate-950/30">
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-teal-600" />
              Medication Alerts ({alerts.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {alertsLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
                <span className="ml-2">Loading alerts...</span>
              </div>
            ) : alerts.length > 0 ? (
              <div className="space-y-4">
                {alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-md motion-reduce:transform-none motion-reduce:transition-none dark:border-slate-700 dark:bg-slate-900 sm:p-5"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <User className="h-4 w-4 text-slate-500" />
                          <span className="font-medium">
                            {alert.customer_name}
                          </span>
                          <Badge
                            variant={
                              alert.already_responded ? "default" : "secondary"
                            }
                            className={
                              alert.already_responded
                                ? "bg-green-100 text-green-800"
                                : "bg-yellow-100 text-yellow-800"
                            }
                          >
                            {alert.already_responded ? "Responded" : "Pending"}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-2 mb-2">
                          <Pill className="h-4 w-4 text-teal-600" />
                          <span className="font-medium text-teal-700">
                            {alert.medication_name}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 text-sm">
                          {alert.active_substance} •{" "}
                          {alert.customer_distance_km.toFixed?.(1) ??
                            alert.customer_distance_km}
                          km away
                        </p>
                        <p className="text-xs text-slate-500 mt-1">
                          {new Date(alert.created_at).toLocaleString()}
                        </p>
                      </div>

                      {!alert.already_responded && (
                        <div className="ml-4 flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-green-600 border-green-200 hover:bg-green-50"
                            onClick={() =>
                              confirmAlertAvailability(alert.id, "available")
                            }
                            disabled={confirmingAlert === alert.id}
                          >
                            {confirmingAlert === alert.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <>
                                <CheckCircle className="h-4 w-4 mr-1" />
                                Available
                              </>
                            )}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-red-600 border-red-200 hover:bg-red-50"
                            onClick={() =>
                              confirmAlertAvailability(alert.id, "unavailable")
                            }
                            disabled={confirmingAlert === alert.id}
                          >
                            {confirmingAlert === alert.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <>
                                <X className="h-4 w-4 mr-1" />
                                Not Available
                              </>
                            )}
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center py-12 text-center">
                <div className="mb-3 rounded-2xl bg-teal-50 p-4 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300">
                  <BadgeCheck className="h-7 w-7" aria-hidden="true" />
                </div>
                <p className="font-medium text-slate-800 dark:text-slate-200">
                  No alerts at this time
                </p>
                <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
                  Users will be able to create medication availability alerts
                  for your pharmacy
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
