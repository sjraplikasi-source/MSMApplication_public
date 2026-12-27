import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";
import toast from "react-hot-toast";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Loader2,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  XCircle,
} from "lucide-react";

type StocktakeStatus = "counting" | "submitted" | "approved" | "rejected" | "cancelled";

type Permissions = {
  can_count: boolean;
  can_approve: boolean;
};

type Stocktake = {
  stocktake_id: string;
  reference_code: string;
  status: StocktakeStatus;
  notes: string | null;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
  submitted_at: string | null;
  reviewed_by: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  total_items: number;
  counted_items: number;
  adjustment_items: number;
};

type StocktakeItem = {
  item_id: string;
  tool_id: string;
  tool_name: string;
  category: string | null;
  location: string | null;
  system_total_snapshot: number | null;
  system_available_snapshot: number | null;
  active_borrowed_snapshot: number;
  counted_by_name: string | null;
  physical_available_quantity: number | null;
  reason: string | null;
  available_variance: number | null;
  total_variance: number | null;
  applied_total_after: number | null;
  applied_available_after: number | null;
};

type CountDraft = {
  physical: string;
  reason: string;
};

const PAGE_SIZE = 20;

function formatDate(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusClass(status: StocktakeStatus) {
  switch (status) {
    case "counting": return "bg-blue-50 text-blue-700 ring-blue-600/20";
    case "submitted": return "bg-amber-50 text-amber-700 ring-amber-600/20";
    case "approved": return "bg-green-50 text-green-700 ring-green-600/20";
    case "rejected": return "bg-red-50 text-red-700 ring-red-600/20";
    default: return "bg-gray-100 text-gray-600 ring-gray-500/20";
  }
}

function statusLabel(status: StocktakeStatus) {
  switch (status) {
    case "counting": return "Counting";
    case "submitted": return "Pending Approval";
    case "approved": return "Approved";
    case "rejected": return "Rejected";
    default: return "Cancelled";
  }
}

export default function StockReconciliation() {
  const { user: currentUser } = useAuth();
  const [permissions, setPermissions] = useState<Permissions>({ can_count: false, can_approve: false });
  const [permissionsLoaded, setPermissionsLoaded] = useState(false);
  const [sessions, setSessions] = useState<Stocktake[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [items, setItems] = useState<StocktakeItem[]>([]);
  const [drafts, setDrafts] = useState<Record<string, CountDraft>>({});
  const [sessionNotes, setSessionNotes] = useState("");
  const [reviewNotes, setReviewNotes] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [locationFilter, setLocationFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingItems, setLoadingItems] = useState(false);
  const [busy, setBusy] = useState(false);

  const selectedSession = sessions.find((session) => session.stocktake_id === selectedSessionId) || null;
  const canEdit = permissions.can_count && selectedSession?.status === "counting";
  const canCancel = canEdit && (permissions.can_approve || selectedSession?.created_by === currentUser?.id);

  const loadSessions = useCallback(async () => {
    const { data, error } = await supabase.rpc("get_tool_stocktakes");
    if (error) throw error;
    const rows = (data || []) as Stocktake[];
    setSessions(rows);
    return rows;
  }, []);

  const loadItems = useCallback(async (stocktakeId: string) => {
    setLoadingItems(true);
    try {
      const { data, error } = await supabase.rpc("get_tool_stocktake_items", {
        p_stocktake_id: stocktakeId,
      });
      if (error) throw error;
      const rows = (data || []) as StocktakeItem[];
      setItems(rows);
      const nextDrafts: Record<string, CountDraft> = {};
      rows.forEach((item) => {
        nextDrafts[item.item_id] = {
          physical: item.physical_available_quantity === null ? "" : String(item.physical_available_quantity),
          reason: item.reason || "",
        };
      });
      setDrafts(nextDrafts);
    } catch (error: any) {
      console.error("LOAD STOCKTAKE ITEMS ERROR:", error);
      toast.error(error?.message || "Gagal memuat detail stocktake.");
      setItems([]);
    } finally {
      setLoadingItems(false);
    }
  }, []);

  const loadPage = useCallback(async () => {
    setLoading(true);
    try {
      const { data: permissionData, error: permissionError } = await supabase.rpc("get_tool_stocktake_permissions");
      if (permissionError) throw permissionError;
      const permission = ((permissionData || [])[0] || { can_count: false, can_approve: false }) as Permissions;
      setPermissions(permission);
      setPermissionsLoaded(true);

      if (!permission.can_count && !permission.can_approve) {
        setSessions([]);
        setSelectedSessionId(null);
        setItems([]);
        return;
      }

      const rows = await loadSessions();
      const activeSession = rows.find((session) => session.status === "counting" || session.status === "submitted");
      const preferred = activeSession || rows[0] || null;
      if (preferred) {
        setSelectedSessionId(preferred.stocktake_id);
        setSessionNotes(preferred.notes || "");
        setReviewNotes(preferred.review_notes || "");
        await loadItems(preferred.stocktake_id);
      } else {
        setSelectedSessionId(null);
        setItems([]);
      }
    } catch (error: any) {
      console.error("LOAD STOCK RECONCILIATION ERROR:", error);
      toast.error(error?.message || "Gagal memuat Stock Reconciliation.");
      setPermissionsLoaded(true);
    } finally {
      setLoading(false);
    }
  }, [loadItems, loadSessions]);

  useEffect(() => {
    void loadPage();
  }, [loadPage]);

  const categories = useMemo(
    () => Array.from(new Set(items.map((item) => item.category).filter(Boolean) as string[])).sort(),
    [items]
  );
  const locations = useMemo(
    () => Array.from(new Set(items.map((item) => item.location).filter(Boolean) as string[])).sort(),
    [items]
  );

  const filteredItems = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesSearch = !keyword || [item.tool_name, item.category, item.location]
        .filter(Boolean).some((value) => String(value).toLowerCase().includes(keyword));
      const matchesCategory = categoryFilter === "all" || item.category === categoryFilter;
      const matchesLocation = locationFilter === "all" || item.location === locationFilter;
      return matchesSearch && matchesCategory && matchesLocation;
    });
  }, [items, search, categoryFilter, locationFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleItems = filteredItems.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const counted = items.filter((item) => drafts[item.item_id]?.physical.trim() !== "").length;
  const discrepancies = items.filter((item) => {
    const physical = drafts[item.item_id]?.physical;
    if (physical === undefined || physical.trim() === "") return false;
    const value = Number(physical);
    const borrowed = Number(item.active_borrowed_snapshot || 0);
    const systemAvailable = item.system_available_snapshot;
    const systemTotal = item.system_total_snapshot;
    return systemAvailable !== value || systemTotal !== value + borrowed;
  }).length;

  const updateDraft = (itemId: string, changes: Partial<CountDraft>) => {
    setDrafts((previous) => ({
      ...previous,
      [itemId]: { ...(previous[itemId] || { physical: "", reason: "" }), ...changes },
    }));
  };

  const buildPayload = () => items
    .filter((item) => drafts[item.item_id]?.physical.trim() !== "")
    .map((item) => ({
      item_id: item.item_id,
      physical_available_quantity: Number(drafts[item.item_id].physical),
      reason: drafts[item.item_id]?.reason || "",
    }));

  const handleCreate = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("create_tool_stocktake", {
        p_notes: sessionNotes || null,
      });
      if (error) throw error;
      const newId = data as string;
      const rows = await loadSessions();
      setSelectedSessionId(newId);
      setSearch("");
      setCategoryFilter("all");
      setLocationFilter("all");
      setPage(1);
      await loadItems(newId);
      const created = rows.find((row) => row.stocktake_id === newId);
      setSessionNotes(created?.notes || "");
      toast.success("Sesi stocktake berhasil dibuat. Silakan mulai menghitung stok fisik.");
    } catch (error: any) {
      console.error("CREATE STOCKTAKE ERROR:", error);
      toast.error(error?.message || "Gagal membuat sesi stocktake.");
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    const payload = buildPayload();
    if (payload.length === 0) {
      toast.error("Masukkan minimal satu hasil physical count.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("save_tool_stocktake_counts", {
        p_stocktake_id: selectedSessionId,
        p_items: payload,
      });
      if (error) throw error;
      await loadItems(selectedSessionId as string);
      await loadSessions();
      toast.success("Hasil physical count berhasil disimpan.");
    } catch (error: any) {
      console.error("SAVE STOCKTAKE COUNTS ERROR:", error);
      toast.error(error?.message || "Gagal menyimpan hasil count.");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async () => {
    if (!selectedSessionId) return;
    const uncounted = items.length - counted;
    if (uncounted > 0) {
      toast.error(`Masih ada ${uncounted} tools yang belum dihitung.`);
      return;
    }
    const needsReason = items.some((item) => {
      const physical = Number(drafts[item.item_id]?.physical);
      const targetTotal = physical + Number(item.active_borrowed_snapshot || 0);
      return (
        item.system_available_snapshot !== physical ||
        item.system_total_snapshot !== targetTotal
      ) && !drafts[item.item_id]?.reason?.trim();
    });
    if (needsReason) {
      toast.error("Isi alasan untuk setiap tools yang memiliki selisih stok.");
      return;
    }

    setBusy(true);
    try {
      const { error: saveError } = await supabase.rpc("save_tool_stocktake_counts", {
        p_stocktake_id: selectedSessionId,
        p_items: buildPayload(),
      });
      if (saveError) throw saveError;

      const { error: submitError } = await supabase.rpc("submit_tool_stocktake", {
        p_stocktake_id: selectedSessionId,
        p_notes: sessionNotes || null,
      });
      if (submitError) throw submitError;

      await loadSessions();
      await loadItems(selectedSessionId);
      toast.success("Stocktake berhasil disubmit dan menunggu approval Admin.");
    } catch (error: any) {
      console.error("SUBMIT STOCKTAKE ERROR:", error);
      toast.error(error?.message || "Gagal submit stocktake.");
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async () => {
    if (!selectedSessionId) return;
    const confirmed = window.confirm(
      "Setujui hasil stocktake ini? Stok quantity dan available_quantity akan diperbarui untuk seluruh tools dalam sesi ini."
    );
    if (!confirmed) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("approve_tool_stocktake", {
        p_stocktake_id: selectedSessionId,
        p_review_notes: reviewNotes || null,
      });
      if (error) throw error;
      await loadSessions();
      await loadItems(selectedSessionId);
      toast.success("Stocktake disetujui. Saldo inventaris berhasil diperbarui.");
    } catch (error: any) {
      console.error("APPROVE STOCKTAKE ERROR:", error);
      toast.error(error?.message || "Gagal menyetujui stocktake.");
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    if (!selectedSessionId) return;
    if (!reviewNotes.trim()) {
      toast.error("Catatan penolakan wajib diisi.");
      return;
    }
    if (!window.confirm("Tolak hasil stocktake ini? Stok sistem tidak akan berubah.")) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("reject_tool_stocktake", {
        p_stocktake_id: selectedSessionId,
        p_review_notes: reviewNotes,
      });
      if (error) throw error;
      await loadSessions();
      await loadItems(selectedSessionId);
      toast.success("Stocktake ditolak. Stok sistem tidak berubah.");
    } catch (error: any) {
      console.error("REJECT STOCKTAKE ERROR:", error);
      toast.error(error?.message || "Gagal menolak stocktake.");
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!selectedSessionId || !window.confirm("Batalkan sesi stocktake yang sedang berjalan?")) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("cancel_tool_stocktake", {
        p_stocktake_id: selectedSessionId,
      });
      if (error) throw error;
      await loadSessions();
      setSelectedSessionId(null);
      setItems([]);
      setDrafts({});
      toast.success("Sesi stocktake berhasil dibatalkan.");
    } catch (error: any) {
      console.error("CANCEL STOCKTAKE ERROR:", error);
      toast.error(error?.message || "Gagal membatalkan stocktake.");
    } finally {
      setBusy(false);
    }
  };

  const handleSelectSession = async (session: Stocktake) => {
    setSelectedSessionId(session.stocktake_id);
    setSessionNotes(session.notes || "");
    setReviewNotes(session.review_notes || "");
    setSearch("");
    setCategoryFilter("all");
    setLocationFilter("all");
    setPage(1);
    await loadItems(session.stocktake_id);
  };

  const activeSession = sessions.find((session) => session.status === "counting" || session.status === "submitted") || null;
  const showNoAccess = permissionsLoaded && !permissions.can_count && !permissions.can_approve;

  if (loading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
      </div>
    );
  }

  if (showNoAccess) {
    return (
      <div className="mx-auto max-w-3xl rounded-xl border border-amber-200 bg-amber-50 p-6">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
          <div>
            <h1 className="text-lg font-semibold text-amber-900">Stock Reconciliation Access Required</h1>
            <p className="mt-2 text-sm leading-6 text-amber-800">
              Akun ini belum diberi izin untuk melakukan stock count. Hubungi Administrator untuk memberikan akses kepada personel Tool Keeper.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Stock Reconciliation</h1>
          <p className="mt-1 max-w-3xl text-sm text-gray-500">
            Physical inventory count, discrepancy explanation, and controlled stock adjustment approval.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadPage()}
            disabled={busy || loading}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
          {permissions.can_count && !activeSession && (
            <button
              type="button"
              onClick={() => void handleCreate()}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardCheck className="h-4 w-4" />}
              Start New Count
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" />
          <div className="text-sm leading-6 text-blue-900">
            <p className="font-semibold">Aturan physical count</p>
            <p>
              Masukkan jumlah unit yang secara fisik tersedia dan siap dipinjam pada lokasi yang tercatat. Jangan hitung unit yang masih dipinjam karyawan; jumlah pinjaman aktif dihitung terpisah oleh sistem. Setelah disetujui Admin, total inventory dihitung sebagai physical available + active borrowed.
            </p>
            <p className="mt-2 font-medium text-amber-800">
              Catatan: model stok saat ini hanya memisahkan Available dan Borrowed. Jika ada unit rusak atau under repair yang masih tercatat dalam total quantity, jangan approve stocktake untuk unit tersebut sebelum status stok non-available dimodelkan terpisah.
            </p>
          </div>
        </div>
      </div>

      {!activeSession && permissions.can_count && (
        <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <label className="mb-1.5 block text-sm font-medium text-gray-700" htmlFor="new-stocktake-notes">New Stocktake Notes (optional)</label>
          <input
            id="new-stocktake-notes"
            value={sessionNotes}
            onChange={(event) => setSessionNotes(event.target.value)}
            maxLength={500}
            placeholder="e.g. Monthly Tool Room physical count - December 2026"
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </section>
      )}

      <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-gray-900">Stocktake Sessions</h2>
            <p className="text-xs text-gray-500">Current count and previous audit records.</p>
          </div>
          <span className="text-xs text-gray-500">{sessions.length} sessions</span>
        </div>
        {sessions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-300 px-4 py-8 text-center text-sm text-gray-500">
            Belum ada sesi stocktake. Mulai stock count untuk mengambil snapshot inventaris.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-3 py-2 text-left">Reference</th>
                  <th className="px-3 py-2 text-left">Created By</th>
                  <th className="px-3 py-2 text-left">Created At</th>
                  <th className="px-3 py-2 text-center">Progress</th>
                  <th className="px-3 py-2 text-center">Variance Lines</th>
                  <th className="px-3 py-2 text-left">Status</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((session) => (
                  <tr key={session.stocktake_id} className={`border-t ${selectedSessionId === session.stocktake_id ? "bg-blue-50/60" : "hover:bg-gray-50"}`}>
                    <td className="whitespace-nowrap px-3 py-3 font-semibold text-gray-900">{session.reference_code}</td>
                    <td className="px-3 py-3 text-gray-600">{session.created_by_name || "-"}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-gray-600">{formatDate(session.created_at)}</td>
                    <td className="px-3 py-3 text-center tabular-nums">{session.counted_items}/{session.total_items}</td>
                    <td className="px-3 py-3 text-center tabular-nums">{session.adjustment_items}</td>
                    <td className="px-3 py-3"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${statusClass(session.status)}`}>{statusLabel(session.status)}</span></td>
                    <td className="px-3 py-3 text-right">
                      <button type="button" onClick={() => void handleSelectSession(session)} className="rounded-md px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100">Open</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedSession && (
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="border-b border-gray-200 p-4 sm:p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-gray-900">{selectedSession.reference_code}</h2>
                  <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${statusClass(selectedSession.status)}`}>{statusLabel(selectedSession.status)}</span>
                </div>
                <p className="mt-1 text-xs text-gray-500">Created {formatDate(selectedSession.created_at)} by {selectedSession.created_by_name || "-"}</p>
                {selectedSession.submitted_at && <p className="mt-1 text-xs text-gray-500">Submitted {formatDate(selectedSession.submitted_at)}</p>}
                {selectedSession.reviewed_at && <p className="mt-1 text-xs text-gray-500">Reviewed {formatDate(selectedSession.reviewed_at)} by {selectedSession.reviewed_by_name || "-"}</p>}
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-gray-50 px-3 py-2"><p className="text-xs text-gray-500">Counted</p><p className="text-lg font-bold tabular-nums">{selectedSession.counted_items}/{selectedSession.total_items}</p></div>
                <div className="rounded-lg bg-amber-50 px-3 py-2"><p className="text-xs text-amber-700">Variance</p><p className="text-lg font-bold tabular-nums text-amber-800">{selectedSession.adjustment_items}</p></div>
                <div className="rounded-lg bg-blue-50 px-3 py-2"><p className="text-xs text-blue-700">Progress</p><p className="text-lg font-bold tabular-nums text-blue-800">{selectedSession.total_items ? Math.round((selectedSession.counted_items / selectedSession.total_items) * 100) : 0}%</p></div>
              </div>
            </div>
            {selectedSession.notes && <p className="mt-3 rounded-lg bg-gray-50 p-3 text-sm text-gray-600">{selectedSession.notes}</p>}
          </div>

          {selectedSession.status === "counting" && (
            <div className="border-b border-gray-200 bg-gray-50 p-4">
              <label className="mb-1.5 block text-sm font-medium text-gray-700" htmlFor="stocktake-notes">Session Notes (optional)</label>
              <input id="stocktake-notes" value={sessionNotes} onChange={(event) => setSessionNotes(event.target.value)} maxLength={500} placeholder="e.g. Monthly Tool Room physical count" className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" disabled={!canEdit || busy} />
            </div>
          )}

          <div className="space-y-3 p-4 sm:p-5">
            <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
              <div className="relative md:col-span-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search tool..." className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500" />
              </div>
              <select value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setPage(1); }} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                <option value="all">All Categories</option>
                {categories.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
              <select value={locationFilter} onChange={(event) => { setLocationFilter(event.target.value); setPage(1); }} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                <option value="all">All Locations</option>
                {locations.map((location) => <option key={location} value={location}>{location}</option>)}
              </select>
            </div>

            {loadingItems ? (
              <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-blue-600" /></div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-gray-200">
                <table className="min-w-[1050px] w-full text-sm">
                  <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                    <tr>
                      <th className="px-3 py-3 text-left">Tool / Location</th>
                      <th className="px-3 py-3 text-center">System Total</th>
                      <th className="px-3 py-3 text-center">System Available</th>
                      <th className="px-3 py-3 text-center">Active Borrowed</th>
                      <th className="px-3 py-3 text-left">Physical Available</th>
                      <th className="px-3 py-3 text-left">Variance Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleItems.map((item) => {
                      const draft = drafts[item.item_id] || { physical: "", reason: "" };
                      const hasCount = draft.physical.trim() !== "";
                      const physical = hasCount ? Number(draft.physical) : null;
                      const isVariance = hasCount && (
                        item.system_available_snapshot !== physical ||
                        item.system_total_snapshot !== (Number(physical) + Number(item.active_borrowed_snapshot || 0))
                      );
                      const delta = hasCount && item.system_available_snapshot !== null
                        ? Number(physical) - item.system_available_snapshot
                        : null;
                      return (
                        <tr key={item.item_id} className="border-t border-gray-100 align-top">
                          <td className="px-3 py-3">
                            <p className="font-semibold text-gray-900">{item.tool_name}</p>
                            <p className="mt-0.5 text-xs text-gray-500">{item.category || "-"} · {item.location || "-"}</p>
                          </td>
                          <td className="px-3 py-3 text-center tabular-nums">{item.system_total_snapshot ?? "-"}</td>
                          <td className="px-3 py-3 text-center tabular-nums">{item.system_available_snapshot ?? "-"}</td>
                          <td className="px-3 py-3 text-center tabular-nums">{item.active_borrowed_snapshot}</td>
                          <td className="px-3 py-3">
                            <div className="w-32">
                              <input
                                type="number"
                                min="0"
                                step="1"
                                inputMode="numeric"
                                value={draft.physical}
                                onChange={(event) => updateDraft(item.item_id, { physical: event.target.value.replace(/[^0-9]/g, "") })}
                                disabled={!canEdit || busy}
                                placeholder="Count units"
                                className="w-full rounded-md border border-gray-300 px-2.5 py-2 text-sm tabular-nums outline-none focus:border-blue-500 disabled:bg-gray-100"
                              />
                              {hasCount && (
                                <p className={`mt-1 text-xs font-medium ${isVariance ? "text-amber-700" : "text-green-700"}`}>
                                  {isVariance ? `Variance ${delta === null ? "detected" : delta > 0 ? `+${delta}` : delta}` : "Matches system"}
                                </p>
                              )}
                              {item.counted_by_name && (
                                <p className="mt-1 text-[11px] text-gray-400">Counted by {item.counted_by_name}</p>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <input
                              type="text"
                              maxLength={500}
                              value={draft.reason}
                              onChange={(event) => updateDraft(item.item_id, { reason: event.target.value })}
                              disabled={!canEdit || busy || !isVariance}
                              placeholder={isVariance ? "Required: explain discrepancy" : "Not required"}
                              className="w-full min-w-[230px] rounded-md border border-gray-300 px-2.5 py-2 text-sm outline-none focus:border-blue-500 disabled:bg-gray-50 disabled:text-gray-400"
                            />
                          </td>
                        </tr>
                      );
                    })}
                    {visibleItems.length === 0 && <tr><td colSpan={6} className="px-3 py-10 text-center text-sm text-gray-500">No tools match the current search/filter.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-gray-500">Showing {filteredItems.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(currentPage * PAGE_SIZE, filteredItems.length)} of {filteredItems.length} tools · {counted}/{items.length} counted</p>
              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={currentPage <= 1} className="rounded-md border border-gray-300 p-2 text-gray-600 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
                <span className="text-xs text-gray-600">Page {currentPage} of {totalPages}</span>
                <button type="button" onClick={() => setPage((value) => Math.min(totalPages, value + 1))} disabled={currentPage >= totalPages} className="rounded-md border border-gray-300 p-2 text-gray-600 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-gray-200 bg-gray-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            {canEdit ? (
              <div className="flex flex-wrap gap-2">
                {canCancel && <button type="button" onClick={() => void handleCancel()} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"><XCircle className="h-4 w-4" /> Cancel Count</button>}
                <button type="button" onClick={() => void handleSave()} disabled={busy || counted === 0} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Save Draft</button>
              </div>
            ) : <div className="text-xs text-gray-500">{selectedSession.status === "submitted" ? "Menunggu pemeriksaan dan approval Admin." : selectedSession.status === "approved" ? "Hasil stocktake sudah diterapkan ke saldo inventaris." : selectedSession.status === "rejected" ? "Stocktake ditolak. Stok sistem tidak berubah." : "Sesi ini tidak dapat diedit."}</div>}

            {canEdit && (
              <button type="button" onClick={() => void handleSubmit()} disabled={busy || counted !== items.length} className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"><Send className="h-4 w-4" /> Submit for Approval</button>
            )}

            {permissions.can_approve && selectedSession.status === "submitted" && (
              <div className="w-full space-y-3 lg:max-w-2xl">
                <label className="block text-sm font-medium text-gray-700" htmlFor="review-notes">Admin Review Notes</label>
                <textarea id="review-notes" rows={2} value={reviewNotes} onChange={(event) => setReviewNotes(event.target.value)} maxLength={1000} placeholder="Optional approval notes; required when rejecting." className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500" />
                <div className="flex flex-wrap justify-end gap-2">
                  <button type="button" onClick={() => void handleReject()} disabled={busy || !reviewNotes.trim()} className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"><XCircle className="h-4 w-4" /> Reject</button>
                  <button type="button" onClick={() => void handleApprove()} disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"><ShieldCheck className="h-4 w-4" /> Approve & Apply Stock</button>
                </div>
              </div>
            )}
          </div>

          {selectedSession.review_notes && (
            <div className="border-t border-gray-200 p-4 text-sm text-gray-600">
              <span className="font-semibold text-gray-800">Review notes: </span>{selectedSession.review_notes}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
