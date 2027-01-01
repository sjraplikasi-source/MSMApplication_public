import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  ClipboardList,
  GraduationCap,
  ShieldCheck,
  Users,
  Wrench,
} from "lucide-react";
import { getPeopleOverview } from "./service";
import type { EmployeeSummary } from "./types";

const EMPTY_SUMMARY: EmployeeSummary = {
  total: 0,
  active: 0,
  pendingReview: 0,
  employees: 0,
  contractors: 0,
};

export default function PeopleOverview() {
  const [summary, setSummary] = useState<EmployeeSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    void getPeopleOverview()
      .then((result) => {
        if (mounted) setSummary(result.summary);
      })
      .catch((requestError) => {
        if (mounted) setError(requestError instanceof Error ? requestError.message : "Gagal memuat ringkasan workforce.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const metrics = [
    { label: "Total Personel", value: summary.total, icon: Users, tone: "bg-slate-100 text-slate-700" },
    { label: "Status Active", value: summary.active, icon: ShieldCheck, tone: "bg-emerald-50 text-emerald-700" },
    { label: "Employee", value: summary.employees, icon: Users, tone: "bg-blue-50 text-blue-700" },
    { label: "Contractor", value: summary.contractors, icon: Wrench, tone: "bg-amber-50 text-amber-700" },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-600">Maintenance Workforce Intelligence</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">People &amp; Capability</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">
            Pusat informasi personel maintenance yang menghubungkan Employee Master dengan riwayat pekerjaan, penugasan, maintenance execution, dan aktivitas Tool Room.
          </p>
        </div>
        <Link
          to="/people/employees"
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700"
        >
          Buka Employee Directory <ArrowRight size={16} />
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.map((metric) => {
          const Icon = metric.icon;
          return (
            <div key={metric.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-500">{metric.label}</p>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{loading ? "—" : metric.value.toLocaleString("id-ID")}</p>
                </div>
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${metric.tone}`}><Icon size={18} /></span>
              </div>
            </div>
          );
        })}
      </div>

      <section className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Activity size={18} className="text-violet-600" />
            <h2 className="font-semibold text-slate-900">Employee 360°</h2>
          </div>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Telusuri identitas, employment information, riwayat repair, backlog assignment dan kontribusi pembuatan backlog, Mine Maintenance execution, serta histori peminjaman tools pada satu profil personel.
          </p>
          <Link to="/people/employees" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-violet-700 hover:text-violet-900">
            Cari personel <ArrowRight size={15} />
          </Link>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <ClipboardList size={18} className="text-violet-600" />
            <h2 className="font-semibold text-slate-900">Cakupan data MVP</h2>
          </div>
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            <li className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> R&amp;M Activity dan status approval</li>
            <li className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Backlog creator dan assignment</li>
            <li className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Mine Maintenance execution</li>
            <li className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Tool loan dan damage report</li>
          </ul>
        </div>
      </section>

      <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5">
        <div className="flex items-start gap-3">
          <GraduationCap size={20} className="mt-0.5 shrink-0 text-amber-700" />
          <div>
            <h2 className="text-sm font-semibold text-amber-900">Interpretasi data dan batasan MVP</h2>
            <p className="mt-1 text-sm leading-6 text-amber-800">
              Angka pada tahap ini merupakan riwayat transaksi dan keterlibatan yang tercatat, bukan skor produktivitas atau kompetensi. Approved R&amp;M report dihitung sebagai verified participation. Backlog assignment tidak otomatis membuktikan pekerjaan selesai, dan peminjaman tools tidak membuktikan durasi penggunaan aktual.
            </p>
          </div>
        </div>
      </section>

      <div className="flex items-center gap-2 text-xs text-slate-400">
        <ShieldCheck size={14} />
        Data personel ditampilkan melalui backend People Workforce dengan pembatasan role.
      </div>
    </div>
  );
}
