import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ChevronLeft, ChevronRight, RefreshCw, Search, Users } from "lucide-react";
import { getEmployeeDirectory, getPeopleOverview } from "./service";
import type { EmployeeRecord, EmployeeSummary } from "./types";

const PAGE_SIZE = 25;
const EMPTY_SUMMARY: EmployeeSummary = { total: 0, active: 0, pendingReview: 0, employees: 0, contractors: 0 };

function statusLabel(value: string | null) {
  const labels: Record<string, string> = {
    active: "Active",
    pending_review: "Pending Review",
    inactive: "Inactive",
    resigned: "Resigned",
    terminated: "Terminated",
  };
  return labels[value || ""] || value || "Belum diisi";
}

function statusClass(value: string | null) {
  if (value === "active") return "bg-emerald-50 text-emerald-700 ring-emerald-600/20";
  if (value === "pending_review") return "bg-amber-50 text-amber-700 ring-amber-600/20";
  if (value === "resigned" || value === "terminated") return "bg-rose-50 text-rose-700 ring-rose-600/20";
  return "bg-slate-100 text-slate-600 ring-slate-500/20";
}

export default function EmployeeDirectory() {
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [summary, setSummary] = useState<EmployeeSummary>(EMPTY_SUMMARY);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [employmentType, setEmploymentType] = useState("all");
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState("");
  const [summaryError, setSummaryError] = useState("");

  useEffect(() => {
    let mounted = true;
    void getPeopleOverview()
      .then((result) => { if (mounted) setSummary(result.summary); })
      .catch((requestError) => { if (mounted) setSummaryError(requestError instanceof Error ? requestError.message : "Gagal memuat ringkasan personel."); });
    return () => { mounted = false; };
  }, [reloadKey]);

  useEffect(() => {
    let mounted = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      void getEmployeeDirectory({
        offset: page * PAGE_SIZE,
        limit: PAGE_SIZE,
        search,
        status,
        employment_type: employmentType,
      })
        .then((result) => {
          if (!mounted) return;
          setEmployees(result.employees);
          setTotal(result.total);
        })
        .catch((requestError) => {
          if (!mounted) return;
          setError(requestError instanceof Error ? requestError.message : "Gagal memuat Employee Directory.");
          setEmployees([]);
        })
        .finally(() => {
          if (mounted) {
            setLoading(false);
            setRefreshing(false);
          }
        });
    }, 180);

    return () => {
      mounted = false;
      window.clearTimeout(timer);
    };
  }, [page, search, status, employmentType, reloadKey]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startItem = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const endItem = Math.min((page + 1) * PAGE_SIZE, total);

  const refresh = () => {
    setRefreshing(true);
    setPage(0);
    setReloadKey((current) => current + 1);
  };

  const updateFilter = (setter: (value: string) => void, value: string) => {
    setter(value);
    setPage(0);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-600">People &amp; Capability</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Employee Directory</h1>
          <p className="mt-1 text-sm text-slate-500">Cari personel dan buka Employee 360° Profile untuk melihat riwayat aktivitas lintas modul.</p>
        </div>
        <button type="button" onClick={refresh} disabled={loading} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50">
          <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      {summaryError && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">Ringkasan personel belum dapat dimuat: {summaryError}</div>}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          ["Total Personel", summary.total],
          ["Active", summary.active],
          ["Employee", summary.employees],
          ["Contractor", summary.contractors],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{loading ? "—" : Number(value).toLocaleString("id-ID")}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="grid gap-3 border-b border-slate-100 p-4 lg:grid-cols-[minmax(260px,1fr)_190px_190px]">
          <label className="relative block">
            <span className="sr-only">Cari personel</span>
            <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(0); }}
              placeholder="Cari nama, NRP, posisi, department..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-100"
            />
          </label>
          <select value={status} onChange={(event) => updateFilter(setStatus, event.target.value)} className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-violet-400">
            <option value="all">Semua Status</option>
            <option value="active">Active</option>
            <option value="pending_review">Pending Review</option>
            <option value="inactive">Inactive</option>
            <option value="resigned">Resigned</option>
            <option value="terminated">Terminated</option>
          </select>
          <select value={employmentType} onChange={(event) => updateFilter(setEmploymentType, event.target.value)} className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-violet-400">
            <option value="all">Semua Tipe</option>
            <option value="employee">Employee</option>
            <option value="contractor">Contractor</option>
            <option value="unclassified">Unclassified</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs text-slate-500">
          <span>Menampilkan {startItem.toLocaleString("id-ID")}–{endItem.toLocaleString("id-ID")} dari {total.toLocaleString("id-ID")} personel</span>
          <span className="hidden sm:inline">Employee Master tetap dikelola Admin.</span>
        </div>

        {error && <div className="mx-4 mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"><AlertCircle size={16} className="mt-0.5 shrink-0" />{error}</div>}

        {loading ? (
          <div className="flex min-h-52 items-center justify-center gap-2 text-sm text-slate-500"><RefreshCw size={16} className="animate-spin" /> Memuat Employee Directory...</div>
        ) : employees.length === 0 ? (
          <div className="flex min-h-52 flex-col items-center justify-center px-4 text-center">
            <Users size={28} className="text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-700">Personel tidak ditemukan</p>
            <p className="mt-1 text-xs text-slate-500">Ubah kata kunci atau filter pencarian.</p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Personel</th>
                    <th className="px-4 py-3 font-semibold">Posisi / Department</th>
                    <th className="px-4 py-3 font-semibold">Employment</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Profil</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {employees.map((employee) => <EmployeeRow key={employee.id} employee={employee} />)}
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-slate-100 md:hidden">
              {employees.map((employee) => (
                <Link key={employee.id} to={`/people/employees/${employee.id}`} className="block p-4 transition hover:bg-slate-50">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{employee.name}</p>
                      <p className="mt-0.5 text-xs text-slate-500">NRP: {employee.register_number || "—"}</p>
                      <p className="mt-2 text-xs text-slate-700">{employee.position || "Posisi belum diisi"} · {employee.department || "Department belum diisi"}</p>
                      <p className="mt-1 text-xs text-slate-500">{employee.employment_type === "contractor" ? `Contractor · ${employee.vendor_name || "Vendor belum diisi"}` : employee.employment_type || "Tipe belum diisi"}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset ${statusClass(employee.employment_status)}`}>{statusLabel(employee.employment_status)}</span>
                  </div>
                </Link>
              ))}
            </div>
          </>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
          <button type="button" onClick={() => setPage((current) => Math.max(0, current - 1))} disabled={page === 0 || loading} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft size={15} /> Sebelumnya</button>
          <span className="text-xs tabular-nums text-slate-500">Halaman {Math.min(page + 1, totalPages)} / {totalPages}</span>
          <button type="button" onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))} disabled={page >= totalPages - 1 || loading} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">Berikutnya <ChevronRight size={15} /></button>
        </div>
      </div>
    </div>
  );
}

function EmployeeRow({ employee }: { employee: EmployeeRecord }) {
  return (
    <tr className="hover:bg-slate-50/70">
      <td className="px-4 py-3.5">
        <p className="font-semibold text-slate-900">{employee.name}</p>
        <p className="mt-0.5 text-xs text-slate-500">NRP: {employee.register_number || "—"}</p>
      </td>
      <td className="px-4 py-3.5">
        <p className="text-sm text-slate-800">{employee.position || "—"}</p>
        <p className="mt-0.5 text-xs text-slate-500">{employee.department || "—"}</p>
      </td>
      <td className="px-4 py-3.5">
        <p className="text-sm capitalize text-slate-700">{employee.employment_type || "—"}</p>
        {employee.employment_type === "contractor" && <p className="mt-0.5 text-xs text-slate-500">{employee.vendor_name || "Vendor belum diisi"}</p>}
      </td>
      <td className="px-4 py-3.5"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${statusClass(employee.employment_status)}`}>{statusLabel(employee.employment_status)}</span></td>
      <td className="px-4 py-3.5 text-right"><Link to={`/people/employees/${employee.id}`} className="inline-flex h-8 items-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-violet-700 hover:border-violet-200 hover:bg-violet-50">Employee 360°</Link></td>
    </tr>
  );
}
