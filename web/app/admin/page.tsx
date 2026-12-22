"use client";
import { BASE_URL } from "@/utils/api";
import {
  Activity,
  BadgeCheck,
  Eye,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Pill,
  ShieldCheck,
  Store,
  UserRound,
  Users,
  Trash2,
  UserCog,
} from "lucide-react";
import React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { AdminProtectedRoute } from "@/components/admin-protected-route";
import { toast } from "sonner";
import { useToast } from "@/hooks/use-toast";
import { Search, MapPin, Clock } from "lucide-react";

type User = {
  id: number;
  name: string;
  email: string;
  role: string;
  phone: string;
};

type Pharmacy = {
  id: number;
  name: string;
  address: string;
  phone: string;
  city: string;
  latitude: number;
  longitude: number;
  is_on_duty: boolean;
};

type UserRole = "regular" | "pharmacist" | "admin";

type PlatformStats = {
  pharmacies: number;
  users: number;
  medications: number;
  orders: number;
  medication_alerts: number;
  page_views_today: number;
  page_views_last_30_days: number;
  daily_page_views: Array<{ date: string; views: number }>;
};

const dashboardCardClass = "group rounded-2xl border-slate-200/80 bg-white/85 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-teal-200 hover:shadow-lg hover:shadow-teal-950/5 motion-reduce:transform-none motion-reduce:transition-none dark:border-slate-700 dark:bg-slate-900/80 dark:hover:border-teal-800";

function adminAuthorizationHeaders(): Record<string, string> {
  const token = sessionStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function AdminDashboardContent() {
  const [loading, setLoading] = React.useState(false);
  const [limit, setLimit] = React.useState(10);
  const [users, setUsers] = React.useState<User[]>([]);
  const [page, setPage] = React.useState(1);
  const [totalUsers, setTotalUsers] = React.useState(0);
  const [regularUsers, setRegularUsers] = React.useState(0);
  const [pharmacists, setPharmacists] = React.useState(0);
  const [admins, setAdmins] = React.useState(0);
  const [platformStats, setPlatformStats] = React.useState<PlatformStats | null>(null);
  const [platformStatsLoading, setPlatformStatsLoading] = React.useState(true);
  const [platformStatsError, setPlatformStatsError] = React.useState("");
  
  // Modal state
  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const [selectedUser, setSelectedUser] = React.useState<User | null>(null);
  const [selectedRole, setSelectedRole] = React.useState<UserRole>("regular");
  const [updating, setUpdating] = React.useState(false);
  
  const [isDeleteModalOpen, setIsDeleteModalOpen] = React.useState(false);
  const [userToDelete, setUserToDelete] = React.useState<User | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  // Pharmacy assignment modal state
  const [isPharmacyModalOpen, setIsPharmacyModalOpen] = React.useState(false);
  const [pharmacies, setPharmacies] = React.useState<Pharmacy[]>([]);
  const [filteredPharmacies, setFilteredPharmacies] = React.useState<Pharmacy[]>([]);
  const [pharmacySearch, setPharmacySearch] = React.useState("");
  const [selectedPharmacy, setSelectedPharmacy] = React.useState<Pharmacy | null>(null);
  const [assigningPharmacy, setAssigningPharmacy] = React.useState(false);
  const [pharmaciesLoading, setPharmaciesLoading] = React.useState(false);

  const { toast } = useToast();
  async function fetchUsers() {
    setLoading(true);
    try {
      const res = await fetch(
        `${BASE_URL}/users/list?page=${page}&limit=${limit}`,
        { headers: adminAuthorizationHeaders() },
      );
      const data = await res.json();
      const usersList = data.users || [];
      setUsers(usersList);
      setTotalUsers(data.total || 0);

      // Role counts come from the backend and reflect ALL users,
      // not just the current page.
      setRegularUsers(data.regular || 0);
      setPharmacists(data.pharmacist || 0);
      setAdmins(data.admin || 0);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  }

  React.useEffect(() => {
    fetchUsers();
  }, [page, limit]);

  React.useEffect(() => {
    async function fetchPlatformStats() {
      try {
        const token = sessionStorage.getItem("token");
        if (!token) throw new Error("Please sign in again to view platform statistics.");
        const response = await fetch(`${BASE_URL}/stats`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error(response.status === 403
            ? "Administrator access is required to view these statistics."
            : "Could not load platform statistics.");
        }
        setPlatformStats(await response.json());
      } catch (error) {
        setPlatformStatsError(error instanceof Error ? error.message : "Could not load platform statistics.");
      } finally {
        setPlatformStatsLoading(false);
      }
    }

    fetchPlatformStats();
  }, []);

  // Filter pharmacies based on search
  React.useEffect(() => {
    if (!pharmacySearch.trim()) {
      setFilteredPharmacies(pharmacies);
    } else {
      const filtered = pharmacies.filter(pharmacy =>
        pharmacy.name.toLowerCase().includes(pharmacySearch.toLowerCase()) ||
        pharmacy.address.toLowerCase().includes(pharmacySearch.toLowerCase()) ||
        pharmacy.city.toLowerCase().includes(pharmacySearch.toLowerCase())
      );
      setFilteredPharmacies(filtered);
    }
  }, [pharmacySearch, pharmacies]);

  const fetchPharmacies = async () => {
    setPharmaciesLoading(true);
    try {
      const res = await fetch(`${BASE_URL}/pharmacies`);
      if (res.ok) {
        const data = await res.json();
        setPharmacies(data.pharmacies || []);
        setFilteredPharmacies(data.pharmacies || []);
        console.log(pharmacies)
      } else {
        console.error('Failed to fetch pharmacies');
        toast({
          title: "Failed to load pharmacies",
          description: "Please try again",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error('Error fetching pharmacies:', error);
    } finally {
      setPharmaciesLoading(false);
    }
  };

  const totalPages = Math.ceil(totalUsers / limit);

  const openEditModal = (user: User) => {
    setSelectedUser(user);
    setSelectedRole(user.role as UserRole);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setSelectedUser(null);
    setSelectedRole("regular");
    setUpdating(false);
  };

  const updateUserRole = async () => {
    if (!selectedUser) return;
    
    console.log('updateUserRole called with:', { selectedUser, selectedRole });

    // Proceed with normal role update for all roles
    console.log('Proceeding with role update');
    setUpdating(true);
    try {
      const res = await fetch(`${BASE_URL}/users/id/${selectedUser.id}/role`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...adminAuthorizationHeaders(),
        },
        body: JSON.stringify({ role: selectedRole }),
      });

      console.log('Role update response:', { status: res.status, ok: res.ok });

      if (res.ok) {
        setUsers(prevUsers => 
          prevUsers.map(user => 
            user.id === selectedUser.id 
              ? { ...user, role: selectedRole }
              : user
          )
        );
        closeModal();
        fetchUsers();
        toast({
          title: "Role updated successfully",
          description: `${selectedUser.name} is now a ${selectedRole}`,
        });
      } else {
        console.error('Failed to update user role');
        toast({
          title: "Role update failed",
          description: "Please try again",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error('Error updating user role:', error);
      toast({
        title: "Role update failed",
        description: "Network error occurred",
        variant: "destructive",
      });
    } finally {
      setUpdating(false);
    }
  };

  const openDeleteModal = (user: User) => {
    setUserToDelete(user);
    setIsDeleteModalOpen(true);
  };

  const closeDeleteModal = () => {
    setIsDeleteModalOpen(false);
    setUserToDelete(null);
    setDeleting(false);
  };

  const closePharmacyModal = () => {
    setIsPharmacyModalOpen(false);
    setSelectedPharmacy(null);
    setPharmacySearch("");
    setPharmacies([]);
    setFilteredPharmacies([]);
    setAssigningPharmacy(false);
    // Reset the selected user and role
    setSelectedUser(null);
    setSelectedRole("regular");
  };

  const openPharmacyAssignmentModal = (user: User) => {
    setSelectedUser(user);
    setIsPharmacyModalOpen(true);
    fetchPharmacies();
  };

    const assignPharmacyToUser = async () => {
    if (!selectedUser || !selectedPharmacy) return;

    console.log('assignPharmacyToUser called with:', { selectedUser, selectedPharmacy });

    setAssigningPharmacy(true);
    try {
      // Assign the pharmacy to the user
      console.log('Assigning pharmacy...', selectedPharmacy.id);
      const pharmacyRes = await fetch(`${BASE_URL}/users/id/${selectedUser.id}/assign-pharmacy`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...adminAuthorizationHeaders(),
        },
        body: JSON.stringify({ pharmacy_id: selectedPharmacy.id }),
      });

      console.log('Pharmacy assignment response:', { status: pharmacyRes.status, ok: pharmacyRes.ok });

      if (pharmacyRes.ok) {
        closePharmacyModal();
        fetchUsers(); // Refresh the user list
        toast({
          title: "Pharmacy assigned successfully",
          description: `${selectedUser.name} has been assigned to ${selectedPharmacy.name}`,
        });
      } else {
        console.error('Failed to assign pharmacy');
        toast({
          title: "Pharmacy assignment failed",
          description: "Please try again",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error('Error assigning pharmacy:', error);
      toast({
        title: "Assignment failed",
        description: "Please try again",
        variant: "destructive",
      });
    } finally {
      setAssigningPharmacy(false);
    }
  };

  const deleteUser = async () => {
    if (!userToDelete) return;
    console.log("tod delete", userToDelete.id)
    setDeleting(true);
    try {
      const res = await fetch(`${BASE_URL}/users/id/${userToDelete.id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...adminAuthorizationHeaders(),
        },
      });

      if (res.ok) {
        setUsers(prevUsers => 
          prevUsers.filter(user => user.id !== userToDelete.id)
        );
        closeDeleteModal();
        fetchUsers();
      } else {
        console.error('Failed to delete user');
        toast({
          title: "User deletion failed",
          description: "Please try again",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error('Error deleting user:', error);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-teal-50/70 dark:from-slate-950 dark:via-slate-900 dark:to-teal-950/20">
      <div className="container mx-auto max-w-7xl space-y-8 px-4 py-8 md:px-6 md:py-10">
        {/* Header */}
        <div className="relative mb-2 overflow-hidden rounded-3xl border border-teal-100 bg-gradient-to-r from-teal-50 via-white to-cyan-50 p-6 shadow-sm dark:border-slate-700 dark:from-slate-900 dark:via-slate-900 dark:to-teal-950/40 sm:p-8">
          <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-20 h-56 w-56 rounded-full bg-teal-300/20 blur-3xl dark:bg-teal-500/10" />
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-lg shadow-teal-900/15">
                <ShieldCheck className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-teal-700 dark:text-teal-300">
                  Qayen control center
                </p>
                <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white md:text-4xl">
                  Admin Dashboard
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300 md:text-base">
                  Manage users and monitor platform activity from one place.
                </p>
              </div>
            </div>
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-teal-200 bg-white/75 px-3 py-2 text-sm font-medium text-teal-800 shadow-sm dark:border-teal-800 dark:bg-slate-900/70 dark:text-teal-200">
              <BadgeCheck className="h-4 w-4" aria-hidden="true" />
              Administrator workspace
            </div>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card className={dashboardCardClass}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Users</CardTitle>
              <div className="rounded-xl bg-teal-50 p-2 text-teal-700 transition-colors group-hover:bg-teal-100 dark:bg-teal-950/70 dark:text-teal-300 dark:group-hover:bg-teal-900/70">
                <Users className="h-4 w-4" aria-hidden="true" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{totalUsers}</div>
              <p className="mt-1 text-xs text-muted-foreground">Registered users</p>
            </CardContent>
          </Card>
          
          <Card className={dashboardCardClass}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Regular Users</CardTitle>
              <div className="rounded-xl bg-sky-50 p-2 text-sky-700 transition-colors group-hover:bg-sky-100 dark:bg-sky-950/70 dark:text-sky-300 dark:group-hover:bg-sky-900/70">
                <UserRound className="h-4 w-4" aria-hidden="true" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{regularUsers}</div>
              <p className="mt-1 text-xs text-muted-foreground">Standard accounts</p>
            </CardContent>
          </Card>

          <Card className={dashboardCardClass}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Pharmacists</CardTitle>
              <div className="rounded-xl bg-cyan-50 p-2 text-cyan-700 transition-colors group-hover:bg-cyan-100 dark:bg-cyan-950/70 dark:text-cyan-300 dark:group-hover:bg-cyan-900/70">
                <Store className="h-4 w-4" aria-hidden="true" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{pharmacists}</div>
              <p className="mt-1 text-xs text-muted-foreground">Healthcare providers</p>
            </CardContent>
          </Card>

          <Card className={dashboardCardClass}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Admins</CardTitle>
              <div className="rounded-xl bg-violet-50 p-2 text-violet-700 transition-colors group-hover:bg-violet-100 dark:bg-violet-950/70 dark:text-violet-300 dark:group-hover:bg-violet-900/70">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">{admins}</div>
              <p className="mt-1 text-xs text-muted-foreground">Platform administrators</p>
            </CardContent>
          </Card>
        </div>

        <section className="mb-8 space-y-4" aria-labelledby="platform-overview-title">
          <div>
            <h2 id="platform-overview-title" className="text-2xl font-semibold text-slate-900 dark:text-white">
              Platform overview
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Reservations, activity, and anonymous page views
            </p>
          </div>
          {platformStatsError && (
            <p role="alert" className="text-sm text-red-600">{platformStatsError}</p>
          )}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className={dashboardCardClass}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Pickup orders</CardTitle>
                <div className="rounded-xl bg-teal-50 p-2 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300">
                  <Store className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  {platformStatsLoading ? "—" : platformStats?.orders ?? 0}
                </div>
                <p className="text-xs text-muted-foreground">Total pickup reservations</p>
              </CardContent>
            </Card>
            <Card className={dashboardCardClass}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Medication requests</CardTitle>
                <div className="rounded-xl bg-amber-50 p-2 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
                  <Activity className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  {platformStatsLoading ? "—" : platformStats?.medication_alerts ?? 0}
                </div>
                <p className="text-xs text-muted-foreground">Requests recorded on Qayen</p>
              </CardContent>
            </Card>
            <Card className={dashboardCardClass}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Pharmacies</CardTitle>
                <div className="rounded-xl bg-cyan-50 p-2 text-cyan-700 dark:bg-cyan-950/70 dark:text-cyan-300">
                  <Store className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  {platformStatsLoading ? "—" : platformStats?.pharmacies ?? 0}
                </div>
                <p className="text-xs text-muted-foreground">Registered in the directory</p>
              </CardContent>
            </Card>
            <Card className={dashboardCardClass}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Medications</CardTitle>
                <div className="rounded-xl bg-rose-50 p-2 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
                  <Pill className="h-4 w-4" aria-hidden="true" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  {platformStatsLoading ? "—" : platformStats?.medications ?? 0}
                </div>
                <p className="text-xs text-muted-foreground">In the medication catalog</p>
              </CardContent>
            </Card>
          </div>

          <Card className={dashboardCardClass}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-teal-700 dark:text-teal-300" aria-hidden="true" />
                Website traffic
              </CardTitle>
              <CardDescription>
                {platformStatsLoading
                  ? "Loading page-view counts…"
                  : `${platformStats?.page_views_today ?? 0} views today · ${platformStats?.page_views_last_30_days ?? 0} in the last 30 days`}
                {!platformStatsLoading && (
                  <span className="mt-1 block">Anonymous page views, not unique visitors.</span>
                )}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {platformStats?.daily_page_views.length ? (
                <div className="flex h-40 items-end gap-1.5 rounded-xl bg-slate-50/80 px-3 pt-3 dark:bg-slate-950/40" role="img" aria-label="Daily page views over the last 30 days">
                  {platformStats.daily_page_views.map((day) => {
                    const maxViews = Math.max(
                      ...platformStats.daily_page_views.map(({ views }) => views),
                      1,
                    );
                    return (
                      <div
                        key={day.date}
                        className="min-w-0 flex-1 rounded-t-md bg-gradient-to-t from-teal-700 to-cyan-400 transition-opacity hover:opacity-75"
                        style={{ height: `${Math.max(3, (day.views / maxViews) * 100)}%` }}
                        title={`${day.date}: ${day.views} views`}
                      />
                    );
                  })}
                </div>
              ) : (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {platformStatsLoading ? "Loading traffic data…" : "No page views recorded yet."}
                </p>
              )}
            </CardContent>
          </Card>
        </section>

        {/* Users Table */}
        <Card className="overflow-hidden rounded-2xl border-slate-200/80 bg-white/90 shadow-sm dark:border-slate-700 dark:bg-slate-900/80">
          <CardHeader className="border-b border-slate-100 bg-slate-50/70 px-6 py-5 dark:border-slate-800 dark:bg-slate-950/30">
            <CardTitle className="text-lg">Users Management</CardTitle>
            <CardDescription>
              View and manage all registered users
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex items-center justify-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
                <span className="ml-3 text-slate-600 dark:text-slate-300">Loading users...</span>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users.length > 0 ? (
                      users.map((user) => (
                        <TableRow key={user.id} className="transition-colors hover:bg-teal-50/60 dark:hover:bg-teal-950/30">
                          <TableCell className="font-medium">{user.name}</TableCell>
                          <TableCell>{user.email}</TableCell>
                          <TableCell>
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                              user.role === 'admin' 
                                ? 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300'
                                : 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300'
                            }`}>
                              {user.role}
                            </span>
                          </TableCell>
                          <TableCell>{user.phone}</TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-2">
                              <Dialog open={isModalOpen && selectedUser?.id === user.id} onOpenChange={(open) => {
                                if (!open) closeModal();
                              }}>
                                <DialogTrigger asChild>
                                  <Button variant="outline" size="sm" onClick={() => openEditModal(user)}>
                                    <Edit3 className="h-4 w-4 mr-1" />
                                    Edit Role
                                  </Button>
                                </DialogTrigger>
                              </Dialog>
                              
                              {user.role === "pharmacist" && (
                                <Button 
                                  variant="outline" 
                                  size="sm" 
                                  className="text-teal-600 border-teal-200 hover:bg-teal-50 hover:border-teal-300 dark:text-teal-400 dark:border-teal-800 dark:hover:bg-teal-950"
                                  onClick={() => openPharmacyAssignmentModal(user)}
                                >
                                  <MapPin className="h-4 w-4 mr-1" />
                                  Assign Pharmacy
                                </Button>
                              )}
                              
                              <Dialog open={isDeleteModalOpen && userToDelete?.id === user.id} onOpenChange={(open) => {
                                if (!open) closeDeleteModal();
                              }}>
                                <DialogTrigger asChild>
                                  <Button 
                                    variant="outline" 
                                    size="sm" 
                                    className="text-red-600 border-red-200 hover:bg-red-50 hover:border-red-300 dark:text-red-400 dark:border-red-800 dark:hover:bg-red-950"
                                    onClick={() => openDeleteModal(user)}
                                  >
                                    <Trash2 className="h-4 w-4 mr-1" />
                                    Delete
                                  </Button>
                                </DialogTrigger>
                              </Dialog>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center py-8 text-slate-500 dark:text-slate-400">
                          No users found
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            )}

            {/* Pagination */}
            <div className="flex items-center justify-between mt-6">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Showing {((page - 1) * limit) + 1} to {Math.min(page * limit, totalUsers)} of {totalUsers} users
              </p>
              
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  <ChevronLeft className="h-4 w-4 mr-1" />
                  Previous
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  disabled={page === totalPages}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                  <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Edit Role Modal */}
        <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
          <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <UserCog className="h-5 w-5 text-teal-600 dark:text-teal-400" />
                Edit User Role
              </DialogTitle>
              <DialogDescription>
                Update the role for {selectedUser?.name}. This will change their access permissions.
              </DialogDescription>
            </DialogHeader>
            
            <div className="grid gap-4 py-4">
              <div className="space-y-3">
                <Label htmlFor="role-selection" className="text-sm font-medium">
                  Select Role
                </Label>
                <RadioGroup
                  value={selectedRole}
                  onValueChange={(value) => setSelectedRole(value as UserRole)}
                  className="grid gap-3"
                >
                  <div className="flex items-center space-x-3 rounded-lg border p-3 hover:bg-slate-50 dark:hover:bg-slate-800">
                    <RadioGroupItem value="regular" id="regular" />
                    <div className="space-y-1 flex-1">
                      <Label htmlFor="regular" className="cursor-pointer">
                        <div className="font-medium">Regular User</div>
                        <div className="text-sm text-muted-foreground">
                          Standard user with basic access permissions
                        </div>
                      </Label>
                    </div>
                    <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                  </div>
                  
                  <div className="flex items-center space-x-3 rounded-lg border p-3 hover:bg-slate-50 dark:hover:bg-slate-800">
                    <RadioGroupItem value="pharmacist" id="pharmacist" />
                    <div className="space-y-1 flex-1">
                      <Label htmlFor="pharmacist" className="cursor-pointer">
                        <div className="font-medium">Pharmacist</div>
                        <div className="text-sm text-muted-foreground">
                          Healthcare provider with pharmacy management access
                        </div>
                      </Label>
                    </div>
                    <div className="w-2 h-2 bg-teal-500 rounded-full"></div>
                  </div>
                  
                  <div className="flex items-center space-x-3 rounded-lg border p-3 hover:bg-slate-50 dark:hover:bg-slate-800">
                    <RadioGroupItem value="admin" id="admin" />
                    <div className="space-y-1 flex-1">
                      <Label htmlFor="admin" className="cursor-pointer">
                        <div className="font-medium">Administrator</div>
                        <div className="text-sm text-muted-foreground">
                          Full system access with user management capabilities
                        </div>
                      </Label>
                    </div>
                    <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                  </div>
                </RadioGroup>
              </div>
            </div>
            
            <DialogFooter>
              <Button variant="outline" onClick={closeModal} disabled={updating}>
                Cancel
              </Button>
              <Button onClick={updateUserRole} disabled={updating}>
                {updating ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                    Updating...
                  </>
                ) : (
                  'Update Role'
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation Modal */}
        <Dialog open={isDeleteModalOpen} onOpenChange={setIsDeleteModalOpen}>
          <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-red-600 dark:text-red-400">
                <Trash2 className="h-5 w-5" />
                Delete User
              </DialogTitle>
              <DialogDescription>
                Are you sure you want to delete <strong>{userToDelete?.name}</strong>? This action cannot be undone.
              </DialogDescription>
            </DialogHeader>
            
            <div className="py-4">
              <div className="bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg p-4">
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0">
                    <div className="w-2 h-2 bg-red-500 rounded-full mt-2"></div>
                  </div>
                  <div className="space-y-2">
                    <p className="font-medium text-red-800 dark:text-red-200">
                      This will permanently delete:
                    </p>
                    <ul className="text-sm text-red-700 dark:text-red-300 space-y-1">
                      <li>• User account and profile information</li>
                      <li>• All associated data and preferences</li>
                      <li>• Access permissions and role assignments</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
            
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={closeDeleteModal} disabled={deleting}>
                Cancel
              </Button>
              <Button 
                variant="destructive" 
                onClick={deleteUser} 
                disabled={deleting}
                className="bg-red-600 hover:bg-red-700"
              >
                {deleting ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4 mr-2" />
                    Delete User
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Pharmacy Assignment Modal */}
        <Dialog open={isPharmacyModalOpen} onOpenChange={setIsPharmacyModalOpen}>
          <DialogContent className="sm:max-w-[600px] max-h-[80vh]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <MapPin className="h-5 w-5 text-teal-600 dark:text-teal-400" />
                Assign Pharmacy to {selectedUser?.name}
              </DialogTitle>
              <DialogDescription>
                Select a pharmacy to assign to this pharmacist. They will be able to manage this pharmacy's inventory and orders.
              </DialogDescription>
            </DialogHeader>
            
            <div className="grid gap-4 py-4">
              {/* Search Input */}
              <div className="space-y-2">
                <Label htmlFor="pharmacy-search" className="text-sm font-medium">
                  Search Pharmacies
                </Label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="pharmacy-search"
                    placeholder="Search by name, address, or city..."
                    value={pharmacySearch}
                    onChange={(e) => setPharmacySearch(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>

              {/* Pharmacies List */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">
                  Available Pharmacies ({filteredPharmacies.length})
                </Label>
                
                {pharmaciesLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-teal-600"></div>
                    <span className="ml-3 text-slate-600 dark:text-slate-300">Loading pharmacies...</span>
                  </div>
                ) : (
                  <div className="max-h-[300px] overflow-y-auto border rounded-lg">
                    {filteredPharmacies.length > 0 ? (
                      <div className="space-y-0">
                        {filteredPharmacies.map((pharmacy) => (
                          <div
                            key={pharmacy.id}
                            className={`flex items-start space-x-3 p-4 border-b last:border-b-0 cursor-pointer transition-colors ${
                              selectedPharmacy?.id === pharmacy.id
                                ? 'bg-teal-50 dark:bg-teal-950 border-teal-200 dark:border-teal-800'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                            onClick={() => setSelectedPharmacy(pharmacy)}
                          >
                            <div className="flex-shrink-0 mt-1">
                              <div className={`w-4 h-4 rounded-full border-2 ${
                                selectedPharmacy?.id === pharmacy.id
                                  ? 'border-dark-500 bg-teal-500'
                                  : 'border-slate-300 dark:border-slate-600'
                              }`}>
                                {selectedPharmacy?.id === pharmacy.id && (
                                  <div className="w-2 h-2 bg-white rounded-full m-0.5"></div>
                                )}
                              </div>
                            </div>
                            <div className="flex-1 space-y-1">
                              <div className="flex items-center gap-2">
                                <h4 className="font-medium text-slate-900 dark:text-white">
                                  {pharmacy.name}
                                </h4>
                                {pharmacy.is_on_duty && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300">
                                    <Clock className="w-3 h-3 mr-1" />
                                    On Duty
                                  </span>
                                )}
                              </div>
                              <p className="text-sm text-slate-600 dark:text-slate-300">
                                <MapPin className="w-3 h-3 inline mr-1" />
                                {pharmacy.address}, {pharmacy.city}
                              </p>
                              {pharmacy.phone && (
                                <p className="text-sm text-slate-500 dark:text-slate-400">
                                  📞 {pharmacy.phone}
                                </p>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-8 text-slate-500 dark:text-slate-400">
                        {pharmacySearch ? 'No pharmacies found matching your search' : 'No pharmacies available'}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {selectedPharmacy && (
                <div className="bg-teal-50 dark:bg-teal-950 border border-teal-200 dark:border-teal-800 rounded-lg p-4">
                  <p className="font-medium text-teal-800 dark:text-teal-200 mb-2">
                    Selected Pharmacy:
                  </p>
                  <p className="text-sm text-teal-700 dark:text-teal-300">
                    <strong>{selectedPharmacy.name}</strong> will be assigned to <strong>{selectedUser?.name}</strong> as their managed pharmacy.
                  </p>
                </div>
              )}
            </div>
            
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={closePharmacyModal} disabled={assigningPharmacy}>
                Cancel
              </Button>
              <Button 
                onClick={assignPharmacyToUser} 
                disabled={!selectedPharmacy || assigningPharmacy}
                className="bg-teal-600 hover:bg-teal-700"
              >
                {assigningPharmacy ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                    Assigning...
                  </>
                ) : (
                  <>
                    <MapPin className="h-4 w-4 mr-2" />
                    Assign Pharmacy
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  return (
    <AdminProtectedRoute>
      <AdminDashboardContent />
    </AdminProtectedRoute>
  );
}
