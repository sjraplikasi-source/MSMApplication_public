// src/pages/ToolRoom/pages/ToolList.tsx
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/context/AuthContext";
import toast from "react-hot-toast";
import {
  Archive,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FilterX,
  Loader2,
  MapPin,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Wrench,
  X,
} from "lucide-react";

type ToolRecord = {
  id: string;
  name: string;
  quantity: number | null;
  available_quantity: number | null;
  category: string;
  location: string;
  description: string | null;
  is_active: boolean;
  created_at?: string | null;
  updated_at?: string | null;
};

type ToolFormState = {
  name: string;
  category: string;
  location: string;
  quantity: string;
  description: string;
};

type AvailabilityFilter = "all" | "available" | "limited" | "out" | "mismatch";
type RecordFilter = "active" | "archived" | "all";
type SortOption = "name_asc" | "name_desc" | "stock_desc" | "available_asc" | "location_asc" | "category_asc";

const EMPTY_FORM: ToolFormState = {
  name: "",
  category: "",
  location: "",
  quantity: "1",
  description: "",
};

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];

function numberValue(value: number | null | undefined): number {
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

function getStockState(tool: ToolRecord) {
  const total = numberValue(tool.quantity);
  const available = numberValue(tool.available_quantity);

  if (total < 0 || available < 0 || available > total) {
    return "mismatch" as const;
  }
  if (available === 0) return "out" as const;
  if (available < total) return "limited" as const;
  return "available" as const;
}

function stockLabel(state: ReturnType<typeof getStockState>) {
  switch (state) {
    case "available":
      return "Available";
    case "limited":
      return "Limited Stock";
    case "out":
      return "Out of Stock";
    default:
      return "Check Stock";
  }
}

function stockBadgeClass(state: ReturnType<typeof getStockState>) {
  switch (state) {
    case "available":
      return "bg-green-50 text-green-700 ring-green-600/20";
    case "limited":
      return "bg-amber-50 text-amber-700 ring-amber-600/20";
    case "out":
      return "bg-red-50 text-red-700 ring-red-600/20";
    default:
      return "bg-red-100 text-red-800 ring-red-700/30";
  }
}

export default function ToolList() {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role === "admin";

  const [tools, setTools] = useState<ToolRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [locationFilter, setLocationFilter] = useState("all");
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>("all");
  const [recordFilter, setRecordFilter] = useState<RecordFilter>("active");
  const [sortBy, setSortBy] = useState<SortOption>("name_asc");
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);

  const [showForm, setShowForm] = useState(false);
  const [editingTool, setEditingTool] = useState<ToolRecord | null>(null);
  const [form, setForm] = useState<ToolFormState>(EMPTY_FORM);

  useEffect(() => {
    void fetchTools();
    // Re-fetch after AuthContext resolves the user's role. This also ensures
    // admins can see archived records while other users only see active tools.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  const fetchTools = async () => {
    setLoading(true);
    try {
      let query = supabase
        .from("tools")
        .select(
          "id, name, quantity, available_quantity, category, location, description, is_active, created_at, updated_at"
        )
        .order("name", { ascending: true });

      if (!isAdmin) {
        query = query.eq("is_active", true);
      }

      const { data, error } = await query;
      if (error) {
        if (error.message?.includes("is_active")) {
          throw new Error(
            "Kolom is_active belum tersedia. Jalankan SQL migration Tool List terlebih dahulu."
          );
        }
        throw error;
      }

      setTools((data || []) as ToolRecord[]);
    } catch (error: any) {
      console.error("FETCH TOOLS ERROR:", error);
      toast.error(error?.message || "Gagal memuat data tools");
    } finally {
      setLoading(false);
    }
  };

  const categories = useMemo(
    () =>
      Array.from(new Set(tools.map((tool) => tool.category).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b)
      ),
    [tools]
  );

  const locations = useMemo(
    () =>
      Array.from(new Set(tools.map((tool) => tool.location).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b)
      ),
    [tools]
  );

  const filteredTools = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    const result = tools.filter((tool) => {
      const matchesSearch =
        !keyword ||
        [tool.name, tool.category, tool.location, tool.description, tool.id]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(keyword));

      const matchesCategory =
        categoryFilter === "all" || tool.category === categoryFilter;
      const matchesLocation =
        locationFilter === "all" || tool.location === locationFilter;
      const matchesAvailability =
        availabilityFilter === "all" ||
        getStockState(tool) === availabilityFilter;
      const matchesRecord =
        !isAdmin ||
        recordFilter === "all" ||
        (recordFilter === "active" && tool.is_active) ||
        (recordFilter === "archived" && !tool.is_active);

      return (
        matchesSearch &&
        matchesCategory &&
        matchesLocation &&
        matchesAvailability &&
        matchesRecord
      );
    });

    return result.sort((a, b) => {
      switch (sortBy) {
        case "name_desc":
          return b.name.localeCompare(a.name);
        case "stock_desc":
          return numberValue(b.quantity) - numberValue(a.quantity);
        case "available_asc":
          return numberValue(a.available_quantity) - numberValue(b.available_quantity);
        case "location_asc":
          return a.location.localeCompare(b.location) || a.name.localeCompare(b.name);
        case "category_asc":
          return a.category.localeCompare(b.category) || a.name.localeCompare(b.name);
        case "name_asc":
        default:
          return a.name.localeCompare(b.name);
      }
    });
  }, [
    tools,
    search,
    categoryFilter,
    locationFilter,
    availabilityFilter,
    recordFilter,
    sortBy,
    isAdmin,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredTools.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const startIndex = filteredTools.length === 0 ? 0 : (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, filteredTools.length);
  const paginatedTools = filteredTools.slice(startIndex, endIndex);

  const resetPage = () => setPage(1);

  const resetFilters = () => {
    setSearch("");
    setCategoryFilter("all");
    setLocationFilter("all");
    setAvailabilityFilter("all");
    setRecordFilter("active");
    setSortBy("name_asc");
    setPage(1);
  };

  const openAddForm = () => {
    setEditingTool(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEditForm = (tool: ToolRecord) => {
    setEditingTool(tool);
    setForm({
      name: tool.name || "",
      category: tool.category || "",
      location: tool.location || "",
      quantity: String(numberValue(tool.quantity)),
      description: tool.description || "",
    });
    setShowForm(true);
  };

  const closeForm = () => {
    if (saving) return;
    setShowForm(false);
    setEditingTool(null);
    setForm(EMPTY_FORM);
  };

  const handleFormSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isAdmin) {
      toast.error("Hanya Admin yang dapat mengelola data tools.");
      return;
    }

    const name = form.name.trim();
    const category = form.category.trim();
    const location = form.location.trim();
    const quantity = Number(form.quantity);
    const description = form.description.trim() || null;

    if (!name || !category || !location) {
      toast.error("Nama, kategori, dan lokasi wajib diisi.");
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      toast.error("Total stock harus berupa bilangan bulat minimal 1.");
      return;
    }

    setSaving(true);
    try {
      if (editingTool) {
        const { error } = await supabase.rpc("update_tool_inventory", {
          p_tool_id: editingTool.id,
          p_name: name,
          p_category: category,
          p_location: location,
          p_description: description,
          p_quantity: quantity,
        });
        if (error) throw error;
        toast.success("Data tools dan saldo stok berhasil diperbarui.");
      } else {
        const { error } = await supabase.rpc("create_tool_inventory", {
          p_name: name,
          p_category: category,
          p_location: location,
          p_description: description,
          p_quantity: quantity,
        });
        if (error) throw error;
        toast.success("Tool baru berhasil ditambahkan.");
      }

      setShowForm(false);
      setEditingTool(null);
      setForm(EMPTY_FORM);
      if (!editingTool) {
        setRecordFilter("active");
        setPage(1);
      }
      await fetchTools();
    } catch (error: any) {
      console.error("SAVE TOOL ERROR:", error);
      toast.error(error?.message || "Gagal menyimpan data tools.");
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (tool: ToolRecord) => {
    if (!isAdmin) return;
    const confirmed = window.confirm(
      `Archive "${tool.name}"? Tool tidak akan muncul pada daftar aktif, tetapi histori peminjamannya tetap dipertahankan.`
    );
    if (!confirmed) return;

    setActionId(tool.id);
    try {
      const { error } = await supabase.rpc("archive_tool_inventory", {
        p_tool_id: tool.id,
      });
      if (error) throw error;
      toast.success("Tool berhasil di-archive.");
      setPage(1);
      await fetchTools();
    } catch (error: any) {
      console.error("ARCHIVE TOOL ERROR:", error);
      toast.error(error?.message || "Gagal mengarsipkan tool.");
    } finally {
      setActionId(null);
    }
  };

  const handleReactivate = async (tool: ToolRecord) => {
    if (!isAdmin) return;
    const confirmed = window.confirm(`Aktifkan kembali "${tool.name}"?`);
    if (!confirmed) return;

    setActionId(tool.id);
    try {
      const { error } = await supabase.rpc("reactivate_tool_inventory", {
        p_tool_id: tool.id,
      });
      if (error) throw error;
      toast.success("Tool berhasil diaktifkan kembali.");
      setPage(1);
      await fetchTools();
    } catch (error: any) {
      console.error("REACTIVATE TOOL ERROR:", error);
      toast.error(error?.message || "Gagal mengaktifkan kembali tool.");
    } finally {
      setActionId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      {/* Page heading: no summary cards here; monitoring belongs on Dashboard. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Tool Inventory
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Search, review, and manage registered tools.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
          >
            <Plus className="h-4 w-4" />
            Add Tool
          </button>
        )}
      </div>

      {/* Search and filters */}
      <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
          <div className="relative md:col-span-2 xl:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                resetPage();
              }}
              placeholder="Search name, category, location..."
              className="w-full rounded-lg border border-gray-300 bg-white py-2.5 pl-9 pr-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(event) => {
              setCategoryFilter(event.target.value);
              resetPage();
            }}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            aria-label="Filter category"
          >
            <option value="all">All Categories</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>

          <select
            value={locationFilter}
            onChange={(event) => {
              setLocationFilter(event.target.value);
              resetPage();
            }}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            aria-label="Filter location"
          >
            <option value="all">All Locations</option>
            {locations.map((location) => (
              <option key={location} value={location}>
                {location}
              </option>
            ))}
          </select>

          <select
            value={availabilityFilter}
            onChange={(event) => {
              setAvailabilityFilter(event.target.value as AvailabilityFilter);
              resetPage();
            }}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            aria-label="Filter availability"
          >
            <option value="all">All Availability</option>
            <option value="available">Available</option>
            <option value="limited">Limited Stock</option>
            <option value="out">Out of Stock</option>
            <option value="mismatch">Check Stock</option>
          </select>
        </div>

        <div className="mt-3 flex flex-col gap-3 border-t border-gray-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <select
                value={recordFilter}
                onChange={(event) => {
                  setRecordFilter(event.target.value as RecordFilter);
                  resetPage();
                }}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                aria-label="Filter record status"
              >
                <option value="active">Active Tools</option>
                <option value="archived">Archived Tools</option>
                <option value="all">All Records</option>
              </select>
            )}

            <div className="relative">
              <select
                value={sortBy}
                onChange={(event) => {
                  setSortBy(event.target.value as SortOption);
                  resetPage();
                }}
                className="appearance-none rounded-lg border border-gray-300 bg-white py-2 pl-3 pr-9 text-sm text-gray-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                aria-label="Sort tools"
              >
                <option value="name_asc">Name A–Z</option>
                <option value="name_desc">Name Z–A</option>
                <option value="stock_desc">Highest Total Stock</option>
                <option value="available_asc">Lowest Available Stock</option>
                <option value="location_asc">Location A–Z</option>
                <option value="category_asc">Category A–Z</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            </div>

            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-gray-600 transition hover:bg-gray-100 hover:text-gray-900"
            >
              <FilterX className="h-4 w-4" />
              Reset Filters
            </button>
          </div>

          <button
            type="button"
            onClick={() => void fetchTools()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </section>

      {/* Inventory table */}
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-col gap-2 border-b border-gray-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="font-semibold text-gray-900">Inventory Records</h2>
            <p className="text-xs text-gray-500">
              {filteredTools.length} record{filteredTools.length === 1 ? "" : "s"} found
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <span>Rows per page</span>
            <select
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setPage(1);
              }}
              className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-blue-500"
              aria-label="Rows per page"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[900px] w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Tool</th>
                <th className="px-4 py-3 text-left font-semibold">Category</th>
                <th className="px-4 py-3 text-left font-semibold">Location</th>
                <th className="px-4 py-3 text-center font-semibold">Total</th>
                <th className="px-4 py-3 text-center font-semibold">Available</th>
                <th className="px-4 py-3 text-center font-semibold">Borrowed</th>
                <th className="px-4 py-3 text-left font-semibold">Availability</th>
                {isAdmin && <th className="px-4 py-3 text-right font-semibold">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {loading ? (
                <tr>
                  <td colSpan={isAdmin ? 8 : 7} className="px-4 py-14 text-center text-gray-500">
                    <Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin text-blue-600" />
                    Loading inventory...
                  </td>
                </tr>
              ) : paginatedTools.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 8 : 7} className="px-4 py-14 text-center">
                    <Package className="mx-auto mb-2 h-8 w-8 text-gray-300" />
                    <p className="font-medium text-gray-700">No tools found</p>
                    <p className="mt-1 text-xs text-gray-500">
                      Try changing the search keyword or filters.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedTools.map((tool) => {
                  const total = numberValue(tool.quantity);
                  const available = numberValue(tool.available_quantity);
                  const state = getStockState(tool);
                  const isMismatch = state === "mismatch";
                  const borrowed = isMismatch ? null : total - available;
                  const progress =
                    total > 0 && !isMismatch
                      ? Math.max(0, Math.min(100, (available / total) * 100))
                      : 0;

                  return (
                    <tr key={tool.id} className="transition hover:bg-gray-50/80">
                      <td className="px-4 py-3">
                        <div className="flex min-w-[220px] items-start gap-2.5">
                          <div className="mt-0.5 rounded-lg bg-blue-50 p-2 text-blue-700">
                            <Wrench className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-gray-900">{tool.name}</p>
                            {tool.description && (
                              <p className="mt-0.5 max-w-[260px] truncate text-xs text-gray-500" title={tool.description}>
                                {tool.description}
                              </p>
                            )}
                            {!tool.is_active && (
                              <span className="mt-1 inline-flex rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600">
                                Archived
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-gray-600">{tool.category || "-"}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 text-gray-600">
                          <MapPin className="h-3.5 w-3.5 text-gray-400" />
                          {tool.location || "-"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center font-medium tabular-nums text-gray-800">
                        {total}
                      </td>
                      <td className="px-4 py-3 text-center font-semibold tabular-nums text-gray-900">
                        {available}
                      </td>
                      <td className="px-4 py-3 text-center tabular-nums text-gray-600">
                        {borrowed === null ? "-" : borrowed}
                      </td>
                      <td className="px-4 py-3">
                        <div className="min-w-[130px] space-y-1.5">
                          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${stockBadgeClass(state)}`}>
                            {stockLabel(state)}
                          </span>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                            <div
                              className={`h-full rounded-full ${
                                state === "mismatch"
                                  ? "bg-red-600"
                                  : state === "out"
                                  ? "bg-red-500"
                                  : state === "limited"
                                  ? "bg-amber-500"
                                  : "bg-green-500"
                              }`}
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            {tool.is_active ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditForm(tool)}
                                  disabled={actionId === tool.id}
                                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-blue-700 transition hover:bg-blue-50 disabled:opacity-50"
                                  title="Edit tool"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleArchive(tool)}
                                  disabled={actionId === tool.id}
                                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-gray-600 transition hover:bg-gray-100 disabled:opacity-50"
                                  title="Archive tool"
                                >
                                  {actionId === tool.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Archive className="h-3.5 w-3.5" />
                                  )}
                                  Archive
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleReactivate(tool)}
                                disabled={actionId === tool.id}
                                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-green-700 transition hover:bg-green-50 disabled:opacity-50"
                                title="Reactivate tool"
                              >
                                {actionId === tool.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <RotateCcw className="h-3.5 w-3.5" />
                                )}
                                Reactivate
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-gray-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-gray-500">
            {filteredTools.length === 0
              ? "Showing 0 records"
              : `Showing ${startIndex + 1}–${endIndex} of ${filteredTools.length} tools`}
          </p>
          <div className="flex items-center justify-between gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={currentPage <= 1 || loading}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </button>
            <span className="min-w-[76px] text-center text-sm text-gray-600">
              {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              disabled={currentPage >= totalPages || loading}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Add / Edit modal */}
      {showForm && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tool-form-title"
        >
          <div className="my-8 w-full max-w-lg rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <h2 id="tool-form-title" className="text-lg font-bold text-gray-900">
                  {editingTool ? "Edit Tool" : "Add New Tool"}
                </h2>
                <p className="mt-0.5 text-xs text-gray-500">
                  {editingTool
                    ? "Update tool information and total inventory quantity."
                    : "Register a new tool in the inventory."}
                </p>
              </div>
              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                className="rounded-lg p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 disabled:opacity-40"
                aria-label="Close form"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-4 px-5 py-5">
              <div>
                <label htmlFor="tool-name" className="mb-1.5 block text-sm font-medium text-gray-700">
                  Tool Name <span className="text-red-500">*</span>
                </label>
                <input
                  id="tool-name"
                  type="text"
                  value={form.name}
                  onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                  required
                  maxLength={150}
                  autoFocus
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  placeholder="Enter tool name"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="tool-category" className="mb-1.5 block text-sm font-medium text-gray-700">
                    Category <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="tool-category"
                    type="text"
                    value={form.category}
                    onChange={(event) => setForm((prev) => ({ ...prev, category: event.target.value }))}
                    required
                    maxLength={100}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    placeholder="e.g. Electrical"
                  />
                </div>
                <div>
                  <label htmlFor="tool-location" className="mb-1.5 block text-sm font-medium text-gray-700">
                    Location <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="tool-location"
                    type="text"
                    value={form.location}
                    onChange={(event) => setForm((prev) => ({ ...prev, location: event.target.value }))}
                    required
                    maxLength={100}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    placeholder="e.g. OPP Workshop"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="tool-quantity" className="mb-1.5 block text-sm font-medium text-gray-700">
                  Total Stock <span className="text-red-500">*</span>
                </label>
                <input
                  id="tool-quantity"
                  type="number"
                  min="1"
                  step="1"
                  value={form.quantity}
                  onChange={(event) => setForm((prev) => ({ ...prev, quantity: event.target.value }))}
                  required
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
                {editingTool && (
                  <p className="mt-1.5 text-xs text-gray-500">
                    Unit yang sedang dipinjam akan tetap dihitung. Stok tersedia akan disesuaikan otomatis berdasarkan total stok baru.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="tool-description" className="mb-1.5 block text-sm font-medium text-gray-700">
                  Description
                </label>
                <textarea
                  id="tool-description"
                  rows={3}
                  value={form.description}
                  onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
                  maxLength={1000}
                  className="w-full resize-y rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  placeholder="Optional tool description"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                  className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  {saving ? "Saving..." : editingTool ? "Save Changes" : "Add Tool"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
