import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  CalendarDays,
  ClipboardList,
  Clock3,
  FileCheck2,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { getEmployeeProfile } from "./service";
import type {
  BacklogAssignmentHistory,
  BacklogClosingHistory,
  BacklogHistory,
  EmployeeProfileResponse,
  MaintenanceExecutionHistory,
  RepairReportHistory,
  ToolDamageHistory,
  ToolLoanHistory,
} from "./types";

type ProfileTab = "overview" | "rm" | "backlog" | "mine" | "tools";

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

function formatDateTime(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function titleCase(value?: string | null) {
  if (!value) return "—";
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function statusTone(status?: string | null) {
  if (status === "approved" || status === "closed" || status === "active" || status === "returned") return "bg-emerald-50 text-emerald-700";
  if (status === "submitted" || status === "validated" || status === "reviewed" || status === "borrowed") return "bg-amber-50 text-amber-700";
  if (status === "rejected" || status === "cancelled" || status === "overdue") return "bg-rose-50 text-rose-700";
  return "bg-slate-100 text-slate-600";
}

export default function EmployeeProfile() {
  const { id = "" } = useParams();
  const [data, setData] = useState<EmployeeProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<ProfileTab>("overview");

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setData(null);
    setError("");
    void getEmployeeProfile(id)
      .then((result) => { if (mounted) setData(result); })
      .catch((requestError) => { if (mounted) setError(requestError instanceof Error ? requestError.message : "Gagal memuat Employee 360° Profile."); })
      .finally(() => { if (mounted) { setLoading(false); setRefreshing(false); } });
    return () => { mounted = false; };
  }, [id, reloadKey]);

  const equipmentExposure = useMemo(() => {
    if (!data) return [] as { label: string; count: number }[];
    const counts = new Map<string, number>();
    data.history.repairReports.forEach((report) => {
      const label = report.equipment?.code || report.equipment?.name || "Equipment tidak teridentifikasi";
      counts.set(label, (counts.get(label) || 0) + 1);
    });
    data.history.maintenanceExecutions.forEach((execution) => {
      const label = execution.equipment?.code || execution.equipment?.name || "Equipment tidak teridentifikasi";
      counts.set(label, (counts.get(label) || 0) + 1);
    });
    return [...counts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, 8);
  }, [data]);

  const componentExposure = useMemo(() => {
    if (!data) return [] as { label: string; count: number }[];
    const counts = new Map<string, number>();
    data.history.repairReports.forEach((report) => {
      const label = report.sub_component?.name;
      if (label) counts.set(label, (counts.get(label) || 0) + 1);
    });
    data.history.maintenanceExecutions.forEach((execution) => {
      const label = execution.component?.name;
      if (label) counts.set(label, (counts.get(label) || 0) + 1);
    });
    return [...counts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, 8);
  }, [data]);

  if (loading && !data) {
    return <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-slate-500"><RefreshCw size={16} className="animate-spin" /> Memuat Employee 360° Profile...</div>;
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Link to="/people/employees" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900"><ArrowLeft size={16} /> Kembali ke Employee Directory</Link>
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">{error}</div>
      </div>
    );
  }

  if (!data) return null;
  const { employee, summary, history, dataQuality } = data;
  const metrics = [
    { label: "R&M Participation", value: summary.rmParticipation, detail: `${summary.approvedRmParticipation} approved`, icon: FileCheck2 },
    { label: "Backlog Assignment", value: summary.backlogAssigned, detail: `${summary.backlogCreated} backlog dibuat`, icon: ClipboardList },
    { label: "Mine Maintenance", value: summary.mineMaintenanceExecutions, detail: "Execution tercatat", icon: Wrench },
    { label: "Tool Loan", value: summary.toolLoans, detail: `${summary.toolDamageReports} damage report oleh personel`, icon: PackageCheck },
  ];

  const tabs: { id: ProfileTab; label: string; count?: number }[] = [
    { id: "overview", label: "Overview" },
    { id: "rm", label: "R&M Activity", count: summary.rmParticipation },
    { id: "backlog", label: "Backlog", count: summary.backlogAssigned + summary.backlogCreated + summary.backlogClosedByLinkedAccount },
    { id: "mine", label: "Mine Maintenance", count: summary.mineMaintenanceExecutions },
    { id: "tools", label: "Tool Room", count: summary.toolLoans + summary.toolDamageReports },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/people/employees" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900"><ArrowLeft size={16} /> Employee Directory</Link>
        <button type="button" onClick={() => { setRefreshing(true); setReloadKey((current) => current + 1); }} disabled={loading} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={14} className={refreshing ? "animate-spin" : ""} /> Refresh</button>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-violet-950 px-5 py-6 text-white sm:px-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-white"><Briefcase size={26} /></div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-200">Employee 360° Profile</p>
              <h1 className="mt-1 truncate text-2xl font-bold">{employee.name}</h1>
              <p className="mt-1 text-sm text-slate-300">{employee.position || "Posisi belum diisi"} · {employee.department || "Department belum diisi"}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${employee.employment_status === "active" ? "bg-emerald-400/15 text-emerald-200" : "bg-white/10 text-slate-200"}`}>{titleCase(employee.employment_status)}</span>
              <span className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-slate-200">{titleCase(employee.employment_type)}</span>
            </div>
          </div>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4 sm:px-7">
          <IdentityField label="NRP / Register Number" value={employee.register_number} />
          <IdentityField label="Vendor" value={employee.vendor_name} />
          <IdentityField label="Tanggal Mulai" value={formatDate(employee.employment_start_date)} />
          <IdentityField label="Tanggal Akhir" value={formatDate(employee.employment_end_date)} />
        </div>
      </section>

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.map((metric) => {
          const Icon = metric.icon;
          return <div key={metric.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2"><div><p className="text-xs font-medium text-slate-500">{metric.label}</p><p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{metric.value.toLocaleString("id-ID")}</p><p className="mt-1 text-[11px] text-slate-500">{metric.detail}</p></div><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-700"><Icon size={18} /></span></div>
          </div>;
        })}
      </div>

      <div className="border-b border-slate-200">
        <div className="flex gap-1 overflow-x-auto">
          {tabs.map((item) => <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`whitespace-nowrap border-b-2 px-3 py-3 text-xs font-semibold transition ${tab === item.id ? "border-violet-600 text-violet-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {item.label}{item.count !== undefined && <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] ${tab === item.id ? "bg-violet-100 text-violet-700" : "bg-slate-100 text-slate-500"}`}>{item.count}</span>}
          </button>)}
        </div>
      </div>

      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <SectionTitle icon={<ActivityIcon />} title="Equipment Exposure — Recent Records" subtitle="Equipment pada maksimal 30 R&M report dan 30 Mine Maintenance execution terbaru yang dimuat di profil ini; bukan agregasi seluruh histori." />
            {equipmentExposure.length === 0 ? <EmptyState text="Belum ada transaksi yang dapat membentuk equipment exposure." /> : <div className="mt-4 space-y-3">
              {equipmentExposure.map((item) => <div key={item.label}>
                <div className="mb-1 flex items-center justify-between gap-3 text-xs"><span className="truncate font-medium text-slate-700">{item.label}</span><span className="shrink-0 tabular-nums text-slate-500">{item.count} record</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-violet-500" style={{ width: `${Math.max(4, (item.count / Math.max(...equipmentExposure.map((entry) => entry.count))) * 100)}%` }} /></div>
              </div>)}
            </div>}
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <SectionTitle icon={<Wrench size={18} />} title="Component Exposure — Recent Records" subtitle="Component pada record terbaru yang dimuat; label menyesuaikan relasi sub-component R&M dan component Mine Maintenance." />
            {componentExposure.length === 0 ? <EmptyState text="Belum ada component yang dapat diidentifikasi pada riwayat terbaru." /> : <div className="mt-4 space-y-3">
              {componentExposure.map((item) => <div key={item.label}>
                <div className="mb-1 flex items-center justify-between gap-3 text-xs"><span className="truncate font-medium text-slate-700">{item.label}</span><span className="shrink-0 tabular-nums text-slate-500">{item.count} record</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-sky-500" style={{ width: `${Math.max(4, (item.count / Math.max(...componentExposure.map((entry) => entry.count))) * 100)}%` }} /></div>
              </div>)}
            </div>}
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <SectionTitle icon={<CalendarDays size={18} />} title="Employment Information" subtitle="Data dari Employee Master." />
            <div className="mt-4 grid grid-cols-2 gap-4">
              <IdentityField label="Department" value={employee.department} />
              <IdentityField label="Position" value={employee.position} />
              <IdentityField label="Employment Type" value={titleCase(employee.employment_type)} />
              <IdentityField label="Employment Status" value={titleCase(employee.employment_status)} />
              <IdentityField label="Vendor" value={employee.vendor_name} />
              <IdentityField label="Master Created" value={formatDateTime(employee.created_at)} />
            </div>
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
            <SectionTitle icon={<ShieldCheck size={18} />} title="Data Quality & Interpretation" subtitle="Batasan data yang perlu diperhatikan saat melakukan review personel." />
            {dataQuality.warnings.length > 0 && <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">{dataQuality.warnings.map((warning) => <p key={warning}>• {warning}</p>)}</div>}
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div><h3 className="text-xs font-semibold text-slate-800">Sumber yang belum dapat dihubungkan</h3><div className="mt-2 space-y-2">{dataQuality.excludedSources.map((source) => <div key={source.source} className="rounded-xl bg-slate-50 p-3"><p className="text-xs font-semibold text-slate-700">{source.source}</p><p className="mt-1 text-xs leading-5 text-slate-500">{source.reason}</p></div>)}</div></div>
              <div><h3 className="text-xs font-semibold text-slate-800">Aturan interpretasi</h3><ul className="mt-2 space-y-2 text-xs leading-5 text-slate-600">{dataQuality.interpretation.map((item) => <li key={item} className="rounded-xl bg-slate-50 p-3">{item}</li>)}</ul></div>
            </div>
          </section>
        </div>
      )}

      {tab === "rm" && <RepairReportList rows={history.repairReports} total={summary.rmParticipation} approved={summary.approvedRmParticipation} />}
      {tab === "backlog" && <BacklogSection assignments={history.backlogAssignments} created={history.backlogsCreated} closed={history.backlogsClosed} totals={{ assigned: summary.backlogAssigned, created: summary.backlogCreated, closed: summary.backlogClosedByLinkedAccount }} />}
      {tab === "mine" && <MaintenanceList rows={history.maintenanceExecutions} total={summary.mineMaintenanceExecutions} />}
      {tab === "tools" && <ToolRoomSection loans={history.toolLoans} damages={history.toolDamageReports} totals={{ loans: summary.toolLoans, damages: summary.toolDamageReports }} />}
    </div>
  );
}

function IdentityField({ label, value }: { label: string; value?: string | null }) {
  return <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p><p className="mt-1 break-words text-sm font-medium text-slate-800">{value || "—"}</p></div>;
}

function SectionTitle({ icon, title, subtitle }: { icon: ReactNode; title: string; subtitle: string }) {
  return <div className="flex items-start gap-2"><span className="mt-0.5 text-violet-600">{icon}</span><div><h2 className="text-sm font-semibold text-slate-900">{title}</h2><p className="mt-1 text-xs leading-5 text-slate-500">{subtitle}</p></div></div>;
}

function EmptyState({ text }: { text: string }) {
  return <div className="mt-4 rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500">{text}</div>;
}

function ActivityIcon() {
  return <Clock3 size={18} />;
}

function RepairReportList({ rows, total, approved }: { rows: RepairReportHistory[]; total: number; approved: number }) {
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <SectionTitle icon={<FileCheck2 size={18} />} title="R&M Activity History" subtitle={`${total} laporan melibatkan personel ini; ${approved} di antaranya berstatus approved.`} />
    {rows.length === 0 ? <EmptyState text="Belum ada R&M Activity yang terhubung dengan employee_id ini." /> : <div className="mt-4 divide-y divide-slate-100">
      {rows.map((report) => <RepairReportCard key={report.id} report={report} />)}
    </div>}
    {total > rows.length && <p className="mt-3 text-xs text-slate-500">Menampilkan {rows.length} riwayat terbaru dari {total}. Pagination histori lanjutan dapat ditambahkan setelah validasi kebutuhan volume.</p>}
  </section>;
}

function RepairReportCard({ report }: { report: RepairReportHistory }) {
  return <article className="py-4 first:pt-0 last:pb-0">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><p className="text-sm font-semibold text-slate-900">{report.wo_number || "Repair Report"} · {report.equipment?.code || report.equipment?.name || "Equipment —"}</p><p className="mt-1 text-xs text-slate-500">{formatDate(report.start_date)} · {report.area || report.equipment?.maintenance_area || "Area —"}</p></div>
      <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusTone(report.status)}`}>{titleCase(report.status)}</span>
    </div>
    <p className="mt-2 text-sm text-slate-700">{report.problem_description || report.mechanic_comment || "Tidak ada deskripsi pekerjaan."}</p>
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
      <span>Activity: {report.activity?.name || "—"}</span>
      <span>Type: {report.activity_type?.name || "—"}</span>
      <span>Component: {report.sub_component?.name || "—"}</span>
      <span>Equipment duration: {report.duration ?? "—"} jam</span>
    </div>
    {report.status === "approved" && <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700"><BadgeCheck size={13} /> Approved report — verified participation</p>}
  </article>;
}

function BacklogSection({ assignments, created, closed, totals }: { assignments: BacklogAssignmentHistory[]; created: BacklogHistory[]; closed: BacklogClosingHistory[]; totals: { assigned: number; created: number; closed: number } }) {
  return <div className="grid gap-4 xl:grid-cols-3">
    <BacklogListCard title="Backlog Assignment" description="Penugasan kepada personel; bukan bukti otomatis bahwa pekerjaan telah selesai." total={totals.assigned} rows={assignments.map((item) => ({ id: item.id, date: item.assigned_at, backlog: item.backlog, meta: "Assigned" }))} />
    <BacklogListCard title="Backlog Dibuat" description="Backlog yang dibuat melalui linked application account personel." total={totals.created} rows={created.map((item) => ({ id: item.id, date: item.created_at || item.date, backlog: item, meta: "Creator" }))} />
    <BacklogListCard title="Backlog Ditutup" description="Closure yang dicatat oleh linked application account. Tidak otomatis membuktikan pelaksana tunggal." total={totals.closed} rows={closed.map((item) => ({ id: item.id, date: item.closed_date, backlog: item.backlog, meta: item.mechanic_name || "Closed by linked account" }))} />
  </div>;
}

function BacklogListCard({ title, description, rows, total }: { title: string; description: string; total: number; rows: { id: string; date?: string | null; backlog: BacklogHistory | null; meta: string }[] }) {
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <h2 className="text-sm font-semibold text-slate-900">{title} <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">{total}</span></h2>
    <p className="mt-1 min-h-10 text-xs leading-5 text-slate-500">{description}</p>
    {rows.length === 0 ? <EmptyState text="Belum ada record." /> : <div className="mt-3 space-y-3">
      {rows.map((row) => <div key={row.id} className="rounded-xl border border-slate-100 p-3">
        <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{row.meta}</span><span className="text-[10px] text-slate-400">{formatDate(row.date)}</span></div>
        <p className="mt-1 text-xs font-semibold text-slate-800">{row.backlog?.registration_code || row.backlog?.unit_code || "Backlog"}</p>
        <p className="mt-1 line-clamp-3 text-xs leading-5 text-slate-600">{row.backlog?.problem || "Tidak ada deskripsi."}</p>
        <div className="mt-2 flex items-center justify-between gap-2"><span className="text-[10px] text-slate-400">{row.backlog?.unit_code || "Unit —"}</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${statusTone(row.backlog?.status)}`}>{titleCase(row.backlog?.status)}</span></div>
      </div>)}
    </div>}
    {total > rows.length && <p className="mt-3 text-xs text-slate-500">Menampilkan {rows.length} record terbaru dari {total}.</p>}
  </section>;
}

function MaintenanceList({ rows, total }: { rows: MaintenanceExecutionHistory[]; total: number }) {
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <SectionTitle icon={<Wrench size={18} />} title="Mine Maintenance Execution" subtitle={`${total} execution tercatat dengan personel ini sebagai technician.`} />
    {rows.length === 0 ? <EmptyState text="Belum ada Mine Maintenance execution yang terhubung dengan personel ini." /> : <div className="mt-4 divide-y divide-slate-100">
      {rows.map((item) => <article key={item.id} className="py-4 first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-semibold text-slate-900">{item.equipment?.code || item.equipment?.name || "Equipment —"} · {item.service_type?.name || "Maintenance execution"}</p><p className="mt-1 text-xs text-slate-500">{formatDate(item.execution_date)} · HM {item.hour_meter ?? "—"}</p></div><span className="rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-semibold text-blue-700">Recorded execution</span></div>
        <p className="mt-2 text-sm text-slate-700">{item.actual_work_performed}</p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500"><span>Component: {item.component?.name || "—"}</span><span>Type: {item.service_type?.category || "—"}</span><span>Parts: {item.parts_used || "—"}</span></div>
        {item.notes && <p className="mt-2 text-xs text-slate-500">Notes: {item.notes}</p>}
      </article>)}
    </div>}
    {total > rows.length && <p className="mt-3 text-xs text-slate-500">Menampilkan {rows.length} execution terbaru dari {total}.</p>}
  </section>;
}

function ToolRoomSection({ loans, damages, totals }: { loans: ToolLoanHistory[]; damages: ToolDamageHistory[]; totals: { loans: number; damages: number } }) {
  return <div className="grid gap-4 lg:grid-cols-2">
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <SectionTitle icon={<PackageCheck size={18} />} title="Tool Loan History" subtitle={`${totals.loans} transaksi peminjaman/pengembalian tercatat. Riwayat terbaru ditampilkan di bawah.`} />
      {loans.length === 0 ? <EmptyState text="Belum ada histori peminjaman tools." /> : <div className="mt-4 divide-y divide-slate-100">
        {loans.map((loan) => <article key={loan.id} className="py-3 first:pt-0 last:pb-0">
          <div className="flex items-start justify-between gap-3"><div><p className="text-sm font-semibold text-slate-900">{loan.tool?.name || "Tool tidak teridentifikasi"}</p><p className="mt-1 text-xs text-slate-500">{loan.tool?.category || "Category —"} · Qty {loan.quantity}</p></div><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusTone(loan.status)}`}>{titleCase(loan.status)}</span></div>
          <p className="mt-2 text-[11px] text-slate-500">Dipinjam: {formatDateTime(loan.borrowed_at)}</p>
          <p className="mt-1 text-[11px] text-slate-500">Target kembali: {formatDateTime(loan.expected_return_at)} · Dikembalikan: {formatDateTime(loan.returned_at)}</p>
          {loan.notes && <p className="mt-1 text-xs text-slate-600">{loan.notes}</p>}
        </article>)}
      </div>}
      {totals.loans > loans.length && <p className="mt-3 text-xs text-slate-500">Menampilkan {loans.length} transaksi terbaru dari {totals.loans}.</p>}
    </section>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <SectionTitle icon={<AlertTriangle size={18} />} title="Tool Damage Reports" subtitle={`${totals.damages} laporan kerusakan tercatat dengan personel ini sebagai pelapor.`} />
      {damages.length === 0 ? <EmptyState text="Belum ada tool damage report yang terhubung dengan personel ini." /> : <div className="mt-4 divide-y divide-slate-100">
        {damages.map((damage) => <article key={damage.id} className="py-3 first:pt-0 last:pb-0">
          <div className="flex items-start justify-between gap-3"><div><p className="text-sm font-semibold text-slate-900">{damage.tool?.name || "Tool tidak teridentifikasi"}</p><p className="mt-1 text-xs text-slate-500">{damage.damage_category || "Category belum diisi"} · {formatDateTime(damage.created_at)}</p></div><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusTone(damage.status)}`}>{titleCase(damage.status)}</span></div>
          <p className="mt-2 text-xs leading-5 text-slate-600">{damage.description || "Tidak ada deskripsi."}</p>
          {damage.damage_cause && <p className="mt-1 text-xs text-slate-500">Cause: {damage.damage_cause}</p>}
        </article>)}
      </div>}
      {totals.damages > damages.length && <p className="mt-3 text-xs text-slate-500">Menampilkan {damages.length} laporan terbaru dari {totals.damages}.</p>}
    </section>
  </div>;
}
