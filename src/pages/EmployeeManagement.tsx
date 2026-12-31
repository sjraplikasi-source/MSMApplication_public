import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import {
  AlertCircle,
  Wrench,
  CheckCircle,
  UserRound,
  Pencil,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Users,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";

type EmploymentStatus = "active" | "pending_review" | "inactive" | "resigned" | "terminated";
type EmploymentType = "employee" | "contractor" | "unclassified";
type AccountStatus = "has_account" | "profile_review" | "no_account";

interface EmployeeRecord {
  id: string;
  register_number: string | null;
  name: string;
  position: string;
  department: string;
  employment_type: EmploymentType;
  employment_status: EmploymentStatus;
  vendor_name: string | null;
  employment_start_date: string | null;
  employment_end_date: string | null;
  created_at: string | null;
  account_status: AccountStatus;
  account_email: string | null;
  account_role: string | null;
  account_profile_id: string | null;
}

interface EmployeeFormState {
  register_number: string;
  name: string;
  position: string;
  department: string;
  employment_type: EmploymentType;
  employment_status: EmploymentStatus;
  vendor_name: string;
  employment_start_date: string;
  employment_end_date: string;
}

const EMPTY_FORM: EmployeeFormState = {
  register_number: "",
  name: "",
  position: "",
  department: "",
  employment_type: "employee",
  employment_status: "pending_review",
  vendor_name: "",
  employment_start_date: "",
  employment_end_date: "",
};

const STATUS_OPTIONS: { value: EmploymentStatus; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "pending_review", label: "Pending Review" },
  { value: "inactive", label: "Inactive" },
  { value: "resigned", label: "Resigned" },
  { value: "terminated", label: "Terminated" },
];

async function getFunctionError(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    const payload = await error.context.json().catch(() => null);
    return payload?.error || payload?.message || error.message;
  }
  if (error instanceof Error) return error.message;
  return "Terjadi kesalahan pada Employee Management.";
}

function statusLabel(status: EmploymentStatus) {
  return STATUS_OPTIONS.find((item) => item.value === status)?.label || status;
}

function statusClass(status: EmploymentStatus) {
  switch (status) {
    case "active":
      return "bg-emerald-50 text-emerald-700 ring-emerald-600/20";
    case "pending_review":
      return "bg-amber-50 text-amber-700 ring-amber-600/20";
    case "resigned":
    case "terminated":
      return "bg-rose-50 text-rose-700 ring-rose-600/20";
    default:
      return "bg-slate-100 text-slate-600 ring-slate-500/20";
  }
}

function accountLabel(status: AccountStatus) {
  switch (status) {
    case "has_account": return "Sudah memiliki akun";
    case "profile_review": return "Perlu pemeriksaan profil";
    default: return "Belum memiliki akun";
  }
}

function accountClass(status: AccountStatus) {
  switch (status) {
    case "has_account": return "bg-slate-100 text-slate-700";
    case "profile_review": return "bg-amber-50 text-amber-700";
    default: return "bg-blue-50 text-blue-700";
  }
}

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

export default function EmployeeManagement() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | EmploymentStatus>("all");
  const [accountFilter, setAccountFilter] = useState<"all" | AccountStatus>("all");
  const [typeFilter, setTypeFilter] = useState<"all" | EmploymentType>("all");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<EmployeeFormState>(EMPTY_FORM);

  const loadEmployees = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    else setRefreshing(true);

    try {
      const { data, error } = await supabase.functions.invoke("employee-management", {
        body: { action: "list" },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Gagal memuat Employee Master.");
      setEmployees((data.employees || []) as EmployeeRecord[]);
    } catch (error) {
      console.error("LOAD EMPLOYEE MASTER ERROR:", error);
      toast.error(await getFunctionError(error));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) void loadEmployees();
    else setLoading(false);
  }, [isAdmin, loadEmployees]);

  const filteredEmployees = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return employees.filter((employee) => {
      const matchKeyword = !keyword || [
        employee.name,
        employee.register_number,
        employee.position,
        employee.department,
        employee.vendor_name,
      ].some((value) => String(value || "").toLowerCase().includes(keyword));
      const matchStatus = statusFilter === "all" || employee.employment_status === statusFilter;
      const matchAccount = accountFilter === "all" || employee.account_status === accountFilter;
      const matchType = typeFilter === "all" || employee.employment_type === typeFilter;
      return matchKeyword && matchStatus && matchAccount && matchType;
    });
  }, [employees, search, statusFilter, accountFilter, typeFilter]);

  const summary = useMemo(() => ({
    total: employees.length,
    active: employees.filter((employee) => employee.employment_status === "active").length,
    pending: employees.filter((employee) => employee.employment_status === "pending_review").length,
    withAccount: employees.filter((employee) => employee.account_status === "has_account").length,
  }), [employees]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setIsFormOpen(true);
  };

  const openEdit = (employee: EmployeeRecord) => {
    setEditingId(employee.id);
    setForm({
      register_number: employee.register_number || "",
      name: employee.name || "",
      position: employee.position || "",
      department: employee.department || "",
      employment_type: employee.employment_type || "employee",
      employment_status: employee.employment_status || "pending_review",
      vendor_name: employee.vendor_name || "",
      employment_start_date: employee.employment_start_date || "",
      employment_end_date: employee.employment_end_date || "",
    });
    setIsFormOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setIsFormOpen(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
  };

  const updateForm = <K extends keyof EmployeeFormState,>(key: K, value: EmployeeFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isAdmin) {
      toast.error("Hanya Admin yang dapat mengelola Employee Master.");
      return;
    }

    if (form.employment_type === "contractor" && !form.vendor_name.trim()) {
      toast.error("Nama vendor wajib diisi untuk Contractor.");
      return;
    }

    setSaving(true);
    try {
      const action = editingId ? "update" : "create";
      const { data, error } = await supabase.functions.invoke("employee-management", {
        body: {
          action,
          ...(editingId ? { id: editingId } : {}),
          ...form,
          register_number: form.register_number.trim() || null,
          vendor_name: form.employment_type === "contractor" ? form.vendor_name.trim() : null,
          employment_start_date: form.employment_start_date || null,
          employment_end_date: form.employment_end_date || null,
        },
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Data Employee gagal disimpan.");

      toast.success(data.message || "Data Employee berhasil disimpan.");
      setIsFormOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      await loadEmployees(true);
    } catch (error) {
      console.error("SAVE EMPLOYEE ERROR:", error);
      toast.error(await getFunctionError(error));
    } finally {
      setSaving(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
        Akses ditolak. Employee Management hanya dapat digunakan oleh Admin.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Employee Management</h1>
          <p className="mt-1 text-sm text-slate-500">Kelola Employee Master sebagai sumber identitas karyawan untuk akun MSM.</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void loadEmployees(true)}
            disabled={refreshing || loading}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
            Refresh
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-violet-700"
          >
            <Plus size={17} />
            Tambah Employee
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <SummaryCard icon={<Users size={18} />} label="Total Employee" value={summary.total} />
        <SummaryCard icon={<CheckCircle size={18} />} label="Status Active" value={summary.active} tone="green" />
        <SummaryCard icon={<AlertCircle size={18} />} label="Perlu Review" value={summary.pending} tone="amber" />
        <SummaryCard icon={<UserRound size={18} />} label="Sudah Memiliki Akun" value={summary.withAccount} />
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="grid gap-3 border-b border-slate-100 p-4 lg:grid-cols-[minmax(240px,1fr)_180px_180px_180px]">
          <div className="relative">
            <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari nama, NRP, posisi, department, vendor..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100"
            />
          </div>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} className="h-10 rounded-xl border border-slate-200 px-3 text-sm text-slate-700 outline-none focus:border-violet-400">
            <option value="all">Semua Status</option>
            {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value} disabled={form.employment_type === "unclassified" && option.value === "active"}>{option.label}</option>)}
          </select>
          <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as typeof typeFilter)} className="h-10 rounded-xl border border-slate-200 px-3 text-sm text-slate-700 outline-none focus:border-violet-400">
            <option value="all">Semua Tipe</option>
            <option value="employee">Employee</option>
            <option value="contractor">Contractor</option>
            <option value="unclassified">Belum diklasifikasikan</option>
          </select>
          <select value={accountFilter} onChange={(event) => setAccountFilter(event.target.value as typeof accountFilter)} className="h-10 rounded-xl border border-slate-200 px-3 text-sm text-slate-700 outline-none focus:border-violet-400">
            <option value="all">Semua Status Akun</option>
            <option value="has_account">Sudah memiliki akun</option>
            <option value="no_account">Belum memiliki akun</option>
            <option value="profile_review">Perlu pemeriksaan profil</option>
          </select>
        </div>

        <div className="flex items-center justify-between px-4 py-3 text-xs text-slate-500">
          <span>Menampilkan {filteredEmployees.length} dari {employees.length} Employee</span>
          <span>Penghapusan permanen tidak tersedia untuk menjaga histori transaksi.</span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 px-4 py-16 text-sm text-slate-500">
            <Loader2 size={18} className="animate-spin" /> Memuat Employee Master...
          </div>
        ) : filteredEmployees.length === 0 ? (
          <div className="px-4 py-16 text-center">
            <Users size={28} className="mx-auto text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-700">Employee tidak ditemukan</p>
            <p className="mt-1 text-xs text-slate-500">Ubah kata kunci atau filter pencarian.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[1050px] w-full border-collapse text-left">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Employee</th>
                  <th className="px-4 py-3 font-semibold">Posisi / Department</th>
                  <th className="px-4 py-3 font-semibold">Tipe</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Akun MSM</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEmployees.map((employee) => (
                  <tr key={employee.id} className="align-top hover:bg-slate-50/70">
                    <td className="px-4 py-4">
                      <div className="font-semibold text-slate-800">{employee.name}</div>
                      <div className="mt-1 text-xs text-slate-500">NRP: {employee.register_number || "Belum tersedia"}</div>
                    </td>
                    <td className="px-4 py-4">
                      <div className="text-sm font-medium text-slate-700">{employee.position}</div>
                      <div className="mt-1 text-xs text-slate-500">{employee.department}</div>
                    </td>
                    <td className="px-4 py-4">
                      <div className="text-sm text-slate-700">{employee.employment_type === "contractor" ? "Contractor" : employee.employment_type === "employee" ? "Employee" : "Belum diklasifikasikan"}</div>
                      {employee.employment_type === "contractor" && <div className="mt-1 text-xs text-slate-500">{employee.vendor_name || "Vendor belum diisi"}</div>}
                    </td>
                    <td className="px-4 py-4">
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${statusClass(employee.employment_status)}`}>
                        {statusLabel(employee.employment_status)}
                      </span>
                      {(employee.employment_start_date || employee.employment_end_date) && (
                        <div className="mt-2 text-[11px] text-slate-500">
                          {formatDate(employee.employment_start_date)} – {formatDate(employee.employment_end_date)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${accountClass(employee.account_status)}`}>
                        {accountLabel(employee.account_status)}
                      </span>
                      {employee.account_email && <div className="mt-1 max-w-[220px] truncate text-xs text-slate-500">{employee.account_email}</div>}
                      {employee.account_role && <div className="mt-0.5 text-[11px] capitalize text-slate-400">Role: {employee.account_role.replaceAll("_", " ")}</div>}
                    </td>
                    <td className="px-4 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(employee)}
                        className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-violet-200 hover:bg-violet-50 hover:text-violet-700"
                      >
                        <Pencil size={14} /> Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-xs leading-5 text-blue-800">
        <AlertCircle size={16} className="mt-0.5 shrink-0" />
        <p>Status Active menjadi syarat Employee dapat dipilih di Register User. Mengubah status ke Resigned, Terminated, atau Inactive tidak otomatis menonaktifkan akun login yang sudah ada; proses penonaktifan akun aplikasi perlu dikelola terpisah.</p>
      </div>

      {isFormOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/45 p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="employee-form-title">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-4">
              <div>
                <h2 id="employee-form-title" className="text-lg font-bold text-slate-900">{editingId ? "Edit Employee" : "Tambah Employee"}</h2>
                <p className="mt-0.5 text-xs text-slate-500">Data ini menjadi referensi Employee Master untuk Register User.</p>
              </div>
              <button type="button" onClick={closeForm} disabled={saving} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40" aria-label="Tutup form">
                <X size={19} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Nama Karyawan" required>
                  <input required maxLength={150} value={form.name} onChange={(event) => updateForm("name", event.target.value)} placeholder="Nama sesuai data resmi HC" className={inputClass} />
                </FormField>
                <FormField label="NRP" hint="Boleh dikosongkan bila NRP belum tersedia. Akun MSM belum dapat dibuat tanpa NRP valid.">
                  <input maxLength={50} value={form.register_number} onChange={(event) => updateForm("register_number", event.target.value)} placeholder="Masukkan NRP" className={inputClass} />
                </FormField>
                <FormField label="Posisi / Jabatan" required>
                  <input required maxLength={120} value={form.position} onChange={(event) => updateForm("position", event.target.value)} placeholder="Contoh: Mechanic" className={inputClass} />
                </FormField>
                <FormField label="Department" required>
                  <input required maxLength={120} value={form.department} onChange={(event) => updateForm("department", event.target.value)} placeholder="Contoh: OPP" className={inputClass} />
                </FormField>
              </div>

              <div className="border-t border-slate-100 pt-4">
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800"><Wrench size={16} /> Hubungan Kerja</div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Tipe Hubungan Kerja" required>
                    <select required value={form.employment_type} onChange={(event) => updateForm("employment_type", event.target.value as EmploymentType)} className={inputClass}>
                      <option value="employee">Employee</option>
                      <option value="contractor">Contractor</option>
                      <option value="unclassified">Belum diklasifikasikan</option>
                    </select>
                    {form.employment_type === "unclassified" && (
                      <span className="block text-[11px] leading-4 text-amber-700">Pilih Employee atau Contractor sebelum mengaktifkan kelayakan akun MSM.</span>
                    )}
                  </FormField>
                  <FormField label="Status Kepegawaian" required>
                    <select required value={form.employment_status} onChange={(event) => updateForm("employment_status", event.target.value as EmploymentStatus)} className={inputClass}>
                      {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value} disabled={form.employment_type === "unclassified" && option.value === "active"}>{option.label}</option>)}
                    </select>
                  </FormField>
                  {form.employment_type === "contractor" && (
                    <FormField label="Nama Vendor / Kontraktor" required>
                      <input required value={form.vendor_name} onChange={(event) => updateForm("vendor_name", event.target.value)} placeholder="Nama perusahaan kontraktor" className={inputClass} />
                    </FormField>
                  )}
                  <FormField label="Tanggal Mulai" hint="Opsional">
                    <input type="date" value={form.employment_start_date} onChange={(event) => updateForm("employment_start_date", event.target.value)} className={inputClass} />
                  </FormField>
                  <FormField label="Tanggal Akhir" hint="Opsional">
                    <input type="date" value={form.employment_end_date} onChange={(event) => updateForm("employment_end_date", event.target.value)} className={inputClass} />
                  </FormField>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-slate-500">Employee tidak dapat dihapus permanen melalui halaman ini.</p>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={closeForm} disabled={saving} className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Batal</button>
                  <button type="submit" disabled={saving} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-60">
                    {saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle size={16} />}
                    {saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Simpan Employee"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const inputClass = "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-100";

function FormField({ children, label, required, hint }: { children: React.ReactNode; label: string; required?: boolean; hint?: string }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-semibold text-slate-700">{label}{required && <span className="ml-1 text-rose-500">*</span>}</span>
      {children}
      {hint && <span className="block text-[11px] leading-4 text-slate-400">{hint}</span>}
    </label>
  );
}

function SummaryCard({ icon, label, value, tone = "slate" }: { icon: React.ReactNode; label: string; value: number; tone?: "slate" | "green" | "amber" }) {
  const toneClass = tone === "green"
    ? "bg-emerald-50 text-emerald-700"
    : tone === "amber"
      ? "bg-amber-50 text-amber-700"
      : "bg-slate-100 text-slate-600";
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${toneClass}`}>{icon}</span>
      </div>
      <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{value.toLocaleString("id-ID")}</div>
    </div>
  );
}
