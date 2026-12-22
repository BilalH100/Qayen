"use client";

import { PickupRequests } from "@/components/pickup-requests";
import { useState, useEffect, use } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Activity,
  AlertTriangleIcon,
  BellRing,
  BadgeCheck,
  CheckCircle2,
  CheckIcon,
  Clock3,
  ClockIcon,
  Pill,
  Store,
  TrendingUp,
  XIcon,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { BASE_URL } from "@/utils/api";

interface MedicationAlert {
  id: number;
  medication_name: string;
  active_substance: string;
  customer_name: string;
  customer_distance_km: number;
  created_at: string;
  expires_at: string;
  already_responded: boolean;
  requested_quantity: number;
}

interface PharmacyStats {
  alerts_received: number;
  responses_sent: number;
  avg_response_time: number;
  availability_rate: number;
}

export default function PharmacistDashboard({ params }: { params: Promise<{ id: string }> }) {
  const pharmacyId = use(params).id;
  const [alerts, setAlerts] = useState<MedicationAlert[]>([]);
  const [stats, setStats] = useState<PharmacyStats>({
    alerts_received: 0,
    responses_sent: 0,
    avg_response_time: 0,
    availability_rate: 0,
  });
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  useEffect(() => {
    fetchDashboardData();
    
    // Set up real-time updates via Server-Sent Events
    const eventSource = new EventSource(`${BASE_URL}/pharmacy/${pharmacyId}/alerts/stream`);
    
    eventSource.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === "new_alert") {
        // The backend only pushes a lightweight { type, alert_id } event over
        // SSE (no full alert payload), so refetch the dashboard to get the
        // complete, joined alert data instead of inserting a partial object.
        fetchDashboardData();
        toast({
          title: "New Medication Alert",
          description: "A patient nearby is looking for a medication you may have.",
          duration: 5000,
        });
      } else if (data.type === "alert_expired" || data.type === "alert_completed") {
        setAlerts(prev => prev.filter(alert => alert.id !== data.alert_id));
      }
    };

    return () => {
      eventSource.close();
    };
  }, [pharmacyId, toast]);

  const fetchDashboardData = async () => {
    try {
      const response = await fetch(`${BASE_URL}/pharmacy/${pharmacyId}/dashboard`);
      const data = await response.json();
      
      if (data.success) {
        setAlerts(data.data.pending_alerts || []);
        setStats(data.data.today_stats || stats);
      }
    } catch (error) {
      console.error("Failed to fetch dashboard data:", error);
      toast({
        title: "Error",
        description: "Failed to load dashboard data",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleResponse = async (alertId: number, responseType: string, substituteData?: any) => {
    try {
      const response = await fetch(`${BASE_URL}/alerts/${alertId}/response`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          pharmacy_id: parseInt(pharmacyId),
          response_type: responseType,
          response_time_seconds: Math.floor((Date.now() - new Date(alerts.find(a => a.id === alertId)?.created_at || 0).getTime()) / 1000),
          ...substituteData,
        }),
      });

      const data = await response.json();
      
      if (data.success) {
        // Remove the alert from the list
        setAlerts(prev => prev.filter(alert => alert.id !== alertId));
        
        // Update stats
        setStats(prev => ({
          ...prev,
          responses_sent: prev.responses_sent + 1,
        }));

        toast({
          title: "Response Sent",
          description: `You responded "${responseType}" to the medication request`,
        });
      } else {
        throw new Error(data.error || "Failed to send response");
      }
    } catch (error) {
      console.error("Failed to send response:", error);
      toast({
        title: "Error",
        description: "Failed to send response",
        variant: "destructive",
      });
    }
  };

  const getTimeRemaining = (expiresAt: string) => {
    const remaining = new Date(expiresAt).getTime() - Date.now();
    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);
    return remaining > 0 ? `${minutes}:${seconds.toString().padStart(2, '0')}` : "Expired";
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] bg-gradient-to-br from-slate-50 via-white to-teal-50/60 dark:from-slate-950 dark:via-slate-900 dark:to-teal-950/20">
        <div className="container mx-auto max-w-7xl px-4 py-8 md:px-6">

          <div className="flex h-64 items-center justify-center">
            <div className="flex items-center gap-3 rounded-2xl border border-teal-100 bg-white/80 px-5 py-4 text-slate-600 shadow-sm dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300">
              <Activity className="h-5 w-5 animate-pulse text-teal-600" aria-hidden="true" />
              <span className="text-sm font-medium">Loading dashboard...</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-teal-50/60 dark:from-slate-950 dark:via-slate-900 dark:to-teal-950/20">
     <div className="container mx-auto max-w-7xl space-y-8 px-4 py-8 md:px-6 md:py-10">
      <PickupRequests pharmacyId={Number(pharmacyId)} />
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
                Pharmacist Dashboard
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                Monitor requests and help patients find their medication.
              </p>
            </div>
          </div>
          <Badge className="w-fit rounded-full border border-teal-200 bg-white/75 px-3 py-2 text-sm font-medium text-teal-800 shadow-sm hover:bg-white dark:border-teal-800 dark:bg-slate-900/70 dark:text-teal-200 dark:hover:bg-slate-900">
            <Store className="me-2 h-4 w-4" aria-hidden="true" />
            Pharmacy #{pharmacyId}
          </Badge>
        </div>
      </div>

      {/* Today's Stats */}
      <div>
       <div className="mb-4">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Today at a glance</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">A quick overview of your pharmacy activity.</p>
       </div>
       <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="group rounded-2xl border-slate-200/80 bg-white/85 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-teal-200 hover:shadow-lg hover:shadow-teal-950/5 motion-reduce:transform-none motion-reduce:transition-none dark:border-slate-700 dark:bg-slate-900/80 dark:hover:border-teal-800">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Alerts Received</CardTitle>
            <div className="rounded-xl bg-teal-50 p-2 text-teal-700 transition-colors group-hover:bg-teal-100 dark:bg-teal-950/70 dark:text-teal-300 dark:group-hover:bg-teal-900/70">
              <BellRing className="h-4 w-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{stats.alerts_received}</div>
            <p className="mt-1 text-xs text-muted-foreground">Medication requests today</p>
          </CardContent>
        </Card>
        
        <Card className="group rounded-2xl border-slate-200/80 bg-white/85 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-teal-200 hover:shadow-lg hover:shadow-teal-950/5 motion-reduce:transform-none motion-reduce:transition-none dark:border-slate-700 dark:bg-slate-900/80 dark:hover:border-teal-800">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Responses Sent</CardTitle>
            <div className="rounded-xl bg-emerald-50 p-2 text-emerald-700 transition-colors group-hover:bg-emerald-100 dark:bg-emerald-950/70 dark:text-emerald-300 dark:group-hover:bg-emerald-900/70">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{stats.responses_sent}</div>
            <p className="mt-1 text-xs text-muted-foreground">Requests answered today</p>
          </CardContent>
        </Card>
        
        <Card className="group rounded-2xl border-slate-200/80 bg-white/85 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-teal-200 hover:shadow-lg hover:shadow-teal-950/5 motion-reduce:transform-none motion-reduce:transition-none dark:border-slate-700 dark:bg-slate-900/80 dark:hover:border-teal-800">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Avg Response Time</CardTitle>
            <div className="rounded-xl bg-sky-50 p-2 text-sky-700 transition-colors group-hover:bg-sky-100 dark:bg-sky-950/70 dark:text-sky-300 dark:group-hover:bg-sky-900/70">
              <Clock3 className="h-4 w-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{stats.avg_response_time}s</div>
            <p className="mt-1 text-xs text-muted-foreground">Time to respond</p>
          </CardContent>
        </Card>
        
        <Card className="group rounded-2xl border-slate-200/80 bg-white/85 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-teal-200 hover:shadow-lg hover:shadow-teal-950/5 motion-reduce:transform-none motion-reduce:transition-none dark:border-slate-700 dark:bg-slate-900/80 dark:hover:border-teal-800">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Availability Rate</CardTitle>
            <div className="rounded-xl bg-violet-50 p-2 text-violet-700 transition-colors group-hover:bg-violet-100 dark:bg-violet-950/70 dark:text-violet-300 dark:group-hover:bg-violet-900/70">
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{Math.round(stats.availability_rate * 100)}%</div>
            <p className="mt-1 text-xs text-muted-foreground">Availability reported today</p>
          </CardContent>
        </Card>
       </div>
      </div>

      {/* Pending Alerts */}
      <Card className="overflow-hidden rounded-2xl border-slate-200/80 bg-white/90 shadow-sm dark:border-slate-700 dark:bg-slate-900/80">
        <CardHeader className="border-b border-slate-100 bg-slate-50/70 px-6 py-5 dark:border-slate-800 dark:bg-slate-950/30">
          <CardTitle className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
              <AlertTriangleIcon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>Pending Medication Requests</span>
          </CardTitle>
          <CardDescription>
            Respond quickly to help customers find their medications
          </CardDescription>
        </CardHeader>
        <CardContent>
          {alerts.length === 0 ? (
            <div className="flex flex-col items-center py-12 text-center">
              <div className="mb-3 rounded-2xl bg-teal-50 p-4 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300">
                <BadgeCheck className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="font-medium text-slate-800 dark:text-slate-200">No pending alerts</p>
              <p className="mt-1 text-sm text-muted-foreground">You&apos;re all caught up for now.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="group space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-md motion-reduce:transform-none motion-reduce:transition-none dark:border-slate-700 dark:bg-slate-900 sm:p-5"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <h3 className="flex items-center gap-2 text-lg font-semibold text-slate-900 dark:text-white">
                        <Pill className="h-4 w-4 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                        {alert.medication_name}
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        Active substance: {alert.active_substance}
                      </p>
                      <p className="text-sm">
                        Customer: {alert.customer_name} • {alert.customer_distance_km.toFixed(1)}km away
                      </p>
                      <p className="text-sm font-medium text-teal-700 dark:text-teal-300">
                        Quantity needed: {alert.requested_quantity ?? 1}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <ClockIcon className="h-4 w-4" />
                      {getTimeRemaining(alert.expires_at)}
                    </div>
                  </div>

                  {!alert.already_responded && (
                    <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                      <Button
                        onClick={() => handleResponse(alert.id, "available")}
                        className="flex items-center gap-2 bg-teal-600 text-white shadow-sm transition-all hover:bg-teal-700 hover:shadow-md focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2"
                      >
                        <CheckIcon className="h-4 w-4" />
                        Available
                      </Button>
                      
                      <Button
                        onClick={() => handleResponse(alert.id, "unavailable")}
                        variant="destructive"
                        className="flex items-center gap-2 shadow-sm transition-all hover:shadow-md focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2"
                      >
                        <XIcon className="h-4 w-4" />
                        Not Available
                      </Button>
                      
                      <Button
                        onClick={() => {
                          // TODO: Open substitute selection modal
                          handleResponse(alert.id, "substitute", {
                            substitute_brand: "Generic Alternative",
                            substitute_notes: "Similar medication available",
                          });
                        }}
                        variant="outline"
                        className="flex items-center gap-2 border-amber-200 text-amber-800 transition-all hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 dark:border-amber-900 dark:text-amber-300 dark:hover:bg-amber-950/50"
                      >
                        <AlertTriangleIcon className="h-4 w-4" />
                        Substitute Available
                      </Button>
                    </div>
                  )}

                  {alert.already_responded && (
                    <div className="pt-2">
                      <Badge variant="secondary">Already Responded</Badge>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
     </div>
    </div>
  );
}
