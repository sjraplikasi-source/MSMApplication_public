//src/pages/ToolRoom/pages/Reports.tsx
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  FileImage,
  FilterX,
  MapPin,
  RefreshCw,
  Search,
  UserRound,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import * as XLSX from "xlsx";

type LoanStatusFilter = "all" | "borrowed" | "returned" | "overdue";

type ToolRoomReport = {
  loan_id: string;
  tool_id: string;
  tool_name: string | null;
  tool_category: string | null;
  tool_location: string | null;
  employee_id: string | null;
  employee_name: string | null;
  employee_register_number: string | null;
  quantity: number;
  borrowed_at: string | null;
  expected_return_at: string | null;
  returned_at: string | null;
  status: "borrowed" | "returned";
  notes: string | null;
  return_photo_url: string | null;
  created_by: string | null;
  created_by_name: string | null;
  is_overdue: boolean;
  total_count: number;
};

type ReportFilters = {
  search: string;
  startDate: string;
  endDate: string;
  status: LoanStatusFilter;
  category: string;
  location: string;
};

const DEFAULT_FILTERS: ReportFilters = {
  search: "",
  startDate: "",
  endDate: "",
  status: "all",
  category: "",
  location: "",
};

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];

function localDateStartIso(value: string): string | null {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day, 0, 0, 0, 0).toISOString();
}

function localDateEndExclusiveIso(value: string): string | null {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day + 1, 0, 0, 0, 0).toISOString();
}

function formatDateTime(value: string | null): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getStatusLabel(record: ToolRoomReport): string {
  if (record.status === "returned") return "Returned";
  return record.is_overdue ? "Overdue" : "Borrowed";
}

function getStatusClass(record: ToolRoomReport): string {
  if (record.status === "returned") {
    return "bg-green-50 text-green-700 ring-green-600/20";
  }
  if (record.is_overdue) {
    return "bg-red-50 text-red-700 ring-red-600/20";
  }
  return "bg-amber-50 text-amber-700 ring-amber-600/20";
}

export default function ToolRoomReports() {
  const [filters, setFilters] = useState<ReportFilters>(DEFAULT_FILTERS);
  const [records, setRecords] = useState<ToolRoomReport[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [locations, setLocations] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [totalCount, setTotalCount] = useState(0);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const firstRecord = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastRecord = Math.min(page * pageSize, totalCount);

  const loadFilterOptions = useCallback(async () => {
    const { data, error } = await supabase
      .from("tools")
      .select("category, location");

    if (error) {
      console.error("Gagal memuat opsi filter Tool Room:", error);
      return;
    }

    const categoryValues = Array.from(
      new Set((data || []).map((item) => item.category).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));
    const locationValues = Array.from(
      new Set((data || []).map((item) => item.location).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));

    setCategories(categoryValues);
    setLocations(locationValues);
  }, []);

  const fetchRecords = useCallback(
    async (targetPage: number, activeFilters: ReportFilters, targetPageSize = pageSize) => {
      setLoading(true);
      try {
        if (
          activeFilters.startDate &&
          activeFilters.endDate &&
          activeFilters.startDate > activeFilters.endDate
        ) {
          throw new Error("Start Date tidak boleh melewati End Date.");
        }

        const { data, error } = await supabase.rpc("get_toolroom_reports", {
          p_start_at: localDateStartIso(activeFilters.startDate),
          p_end_before: localDateEndExclusiveIso(activeFilters.endDate),
          p_status: activeFilters.status,
          p_search: activeFilters.search.trim() || null,
          p_category: activeFilters.category || null,
          p_location: activeFilters.location || null,
          p_page: targetPage,
          p_page_size: targetPageSize,
        });

        if (error) throw error;

        const result = (data || []) as ToolRoomReport[];
        setRecords(result);
        setTotalCount(result.length > 0 ? Number(result[0].total_count) : 0);
        setPage(targetPage);
      } catch (error) {
        console.error("Gagal memuat laporan Tool Room:", error);
        toast.error(
          error instanceof Error
            ? error.message
            : "Gagal memuat data laporan Tool Room."
        );
      } finally {
        setLoading(false);
      }
    },
    [pageSize]
  );

  useEffect(() => {
    void loadFilterOptions();
    void fetchRecords(1, DEFAULT_FILTERS, 25);
    // Initial load only. Filter changes are applied explicitly by the user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFilterChange = (
    field: keyof ReportFilters,
    value: string
  ) => {
    setFilters((current) => ({ ...current, [field]: value }));
  };

  const applyFilters = () => {
    void fetchRecords(1, filters, pageSize);
  };

  const resetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    void fetchRecords(1, DEFAULT_FILTERS, pageSize);
  };

  const changePageSize = (value: number) => {
    setPageSize(value);
    void fetchRecords(1, filters, value);
  };

  const goToPage = (nextPage: number) => {
    if (nextPage < 1 || nextPage > totalPages || nextPage === page) return;
    void fetchRecords(nextPage, filters, pageSize);
  };

  const exportToExcel = async () => {
    if (totalCount === 0) {
      toast.error("Tidak ada data untuk diekspor.");
      return;
    }

    setExporting(true);
    try {
      // Export the complete filtered result, not only the visible page.
      const { data, error } = await supabase.rpc("get_toolroom_reports", {
        p_start_at: localDateStartIso(filters.startDate),
        p_end_before: localDateEndExclusiveIso(filters.endDate),
        p_status: filters.status,
        p_search: filters.search.trim() || null,
        p_category: filters.category || null,
        p_location: filters.location || null,
        p_page: 1,
        p_page_size: 10000,
      });

      if (error) throw error;

      const exportRecords = (data || []) as ToolRoomReport[];
      if (exportRecords.length === 0) {
        toast.error("Tidak ada data untuk diekspor.");
        return;
      }

      const exportData = exportRecords.map((record) => ({
        "Loan ID": record.loan_id,
        Tool: record.tool_name || "-",
        Category: record.tool_category || "-",
        Location: record.tool_location || "-",
        Employee: record.employee_name || "-",
        NRP: record.employee_register_number || "-",
        Quantity: record.quantity,
        "Borrowed At": formatDateTime(record.borrowed_at),
        "Expected Return": formatDateTime(record.expected_return_at),
        "Returned At": formatDateTime(record.returned_at),
        Status: getStatusLabel(record),
        Notes: record.notes || "",
        "Recorded By": record.created_by_name || "-",
        "Return Photo URL": record.return_photo_url || "",
      }));

      const worksheet = XLSX.utils.json_to_sheet(exportData);
      worksheet["!cols"] = [
        { wch: 38 },
        { wch: 30 },
        { wch: 18 },
        { wch: 22 },
        { wch: 28 },
        { wch: 16 },
        { wch: 10 },
        { wch: 22 },
        { wch: 22 },
        { wch: 22 },
        { wch: 16 },
        { wch: 36 },
        { wch: 24 },
        { wch: 60 },
      ];

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Tool Room Reports");
      XLSX.writeFile(workbook, "ToolRoom_Reports.xlsx");

      if (exportRecords.length < totalCount) {
        toast(
          `File berisi ${exportRecords.length} dari ${totalCount} record. Batas ekspor adalah 10.000 record.`,
          { icon: "⚠️" }
        );
      } else {
        toast.success(`${exportRecords.length} record berhasil diekspor.`);
      }
    } catch (error) {
      console.error("Gagal export laporan:", error);
      toast.error("Gagal mengekspor laporan Tool Room.");
    } finally {
      setExporting(false);
    }
  };

  const activeFilterCount = useMemo(
    () =>
      [
        filters.search,
        filters.startDate,
        filters.endDate,
        filters.status !== "all" ? filters.status : "",
        filters.category,
        filters.location,
      ].filter(Boolean).length,
    [filters]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Tool Room Reports</h1>
          <p className="mt-1 text-sm text-gray-500">
            Riwayat peminjaman dan pengembalian tools.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchRecords(page, filters, pageSize)}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-gray-800">
            <Search className="h-4 w-4 text-gray-500" />
            Search & Filters
          </div>
          {activeFilterCount > 0 && (
            <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
              {activeFilterCount} active filter(s)
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          <div className="xl:col-span-3">
            <label className="mb-1.5 block text-xs font-medium text-gray-600">
              Search transaction
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                value={filters.search}
                onChange={(event) => handleFilterChange("search", event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") applyFilters();
                }}
                placeholder="Cari nama tools, kategori, lokasi, nama karyawan, NRP, atau notes..."
                className="w-full rounded-lg border border-gray-300 py-2.5 pl-9 pr-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-600">
              <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" /> Borrowed from</span>
            </label>
            <input
              type="date"
              value={filters.startDate}
              onChange={(event) => handleFilterChange("startDate", event.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-600">
              <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" /> Borrowed until</span>
            </label>
            <input
              type="date"
              value={filters.endDate}
              min={filters.startDate || undefined}
              onChange={(event) => handleFilterChange("endDate", event.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-600">Transaction status</label>
            <select
              value={filters.status}
              onChange={(event) => handleFilterChange("status", event.target.value as LoanStatusFilter)}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              <option value="all">All Status</option>
              <option value="borrowed">Borrowed</option>
              <option value="returned">Returned</option>
              <option value="overdue">Overdue</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-600">Category</label>
            <select
              value={filters.category}
              onChange={(event) => handleFilterChange("category", event.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              <option value="">All Categories</option>
              {categories.map((category) => <option key={category} value={category}>{category}</option>)}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-gray-600">Location</label>
            <select
              value={filters.location}
              onChange={(event) => handleFilterChange("location", event.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              <option value="">All Locations</option>
              {locations.map((location) => <option key={location} value={location}>{location}</option>)}
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-gray-100 pt-4">
          <button
            type="button"
            onClick={resetFilters}
            disabled={loading && activeFilterCount === 0}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            <FilterX className="h-4 w-4" /> Reset
          </button>
          <button
            type="button"
            onClick={applyFilters}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            Apply Filters
          </button>
          <button
            type="button"
            onClick={() => void exportToExcel()}
            disabled={exporting || totalCount === 0}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {exporting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Export Excel
          </button>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-gray-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">Transaction History</h2>
            <p className="mt-0.5 text-xs text-gray-500">
              {totalCount.toLocaleString("id-ID")} record ditemukan sesuai filter.
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <span>Rows:</span>
            <select
              value={pageSize}
              onChange={(event) => changePageSize(Number(event.target.value))}
              className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-blue-500"
            >
              {PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}</option>)}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[1150px] w-full text-left text-sm">
            <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Borrowed At</th>
                <th className="px-4 py-3 font-semibold">Tool</th>
                <th className="px-4 py-3 font-semibold">Borrower</th>
                <th className="px-4 py-3 text-center font-semibold">Qty</th>
                <th className="px-4 py-3 font-semibold">Expected Return</th>
                <th className="px-4 py-3 font-semibold">Returned At</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Recorded By</th>
                <th className="px-4 py-3 text-center font-semibold">Photo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {records.map((record) => (
                <tr key={record.loan_id} className="align-top hover:bg-gray-50/80">
                  <td className="whitespace-nowrap px-4 py-3 text-gray-600">
                    {formatDateTime(record.borrowed_at)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-gray-900">{record.tool_name || "-"}</div>
                    <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs text-gray-500">
                      {record.tool_category && <span>{record.tool_category}</span>}
                      {record.tool_location && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{record.tool_location}</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="inline-flex items-center gap-1.5 font-medium text-gray-800">
                      <UserRound className="h-3.5 w-3.5 text-gray-400" />
                      {record.employee_name || "-"}
                    </div>
                    <div className="mt-1 text-xs text-gray-500">NRP: {record.employee_register_number || "-"}</div>
                  </td>
                  <td className="px-4 py-3 text-center font-semibold tabular-nums text-gray-800">
                    {record.quantity}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-gray-600">
                    {formatDateTime(record.expected_return_at)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-gray-600">
                    {formatDateTime(record.returned_at)}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${getStatusClass(record)}`}>
                      {record.is_overdue && record.status === "borrowed" && <Clock3 className="h-3 w-3" />}
                      {getStatusLabel(record)}
                    </span>
                    {record.notes && (
                      <p className="mt-1.5 max-w-[180px] truncate text-xs text-gray-400" title={record.notes}>
                        {record.notes}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-600">
                    {record.created_by_name || "-"}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {record.return_photo_url ? (
                      <button
                        type="button"
                        onClick={() => setSelectedImage(record.return_photo_url)}
                        className="inline-flex items-center gap-1 rounded-md border border-gray-200 p-1 text-gray-500 hover:border-blue-300 hover:text-blue-600"
                        title="Preview return photo"
                      >
                        <img
                          src={record.return_photo_url}
                          alt="Return evidence"
                          className="h-9 w-9 rounded object-cover"
                        />
                        <FileImage className="mr-1 h-4 w-4" />
                      </button>
                    ) : (
                      <span className="text-gray-300">-</span>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && records.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center gap-2 text-gray-500">
                      <Search className="h-8 w-8 text-gray-300" />
                      <p className="font-medium text-gray-700">No transactions found</p>
                      <p className="text-xs">Ubah filter atau rentang tanggal, lalu coba kembali.</p>
                    </div>
                  </td>
                </tr>
              )}
              {loading && records.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-sm text-gray-500">
                    <RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin" />
                    Loading transactions...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-gray-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-gray-500">
            Showing <span className="font-semibold text-gray-700">{firstRecord}–{lastRecord}</span> of <span className="font-semibold text-gray-700">{totalCount}</span> transactions
          </p>
          <div className="flex items-center justify-between gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => goToPage(page - 1)}
              disabled={loading || page <= 1}
              className="inline-flex items-center gap-1 rounded-md border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" /> Previous
            </button>
            <span className="min-w-[90px] text-center text-xs text-gray-600">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => goToPage(page + 1)}
              disabled={loading || page >= totalPages}
              className="inline-flex items-center gap-1 rounded-md border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {selectedImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Return photo preview"
          onClick={() => setSelectedImage(null)}
          className="fixed inset-0 z-[100] flex cursor-zoom-out items-center justify-center bg-black/85 p-4"
        >
          <div
            className="relative flex max-h-[90vh] max-w-5xl items-center justify-center"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedImage(null)}
              className="absolute -right-3 -top-3 z-10 rounded-full bg-white p-2 text-gray-700 shadow-lg hover:bg-gray-100"
              aria-label="Close image preview"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={selectedImage}
              alt="Tool return condition"
              className="max-h-[85vh] max-w-full rounded-lg object-contain shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
