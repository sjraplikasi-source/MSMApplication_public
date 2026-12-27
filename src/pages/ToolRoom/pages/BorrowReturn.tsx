// src/pages/ToolRoom/pages/BorrowReturn.tsx

import React, { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { QrCode, Loader2, Search, X, Plus, Minus, AlertCircle, UserRound } from "lucide-react";
import toast from "react-hot-toast";
import { BarcodeScanner } from "../components/BarcodeScanner";
import { useAuth } from "@/context/AuthContext";

interface Tool {
  id: string;
  name: string;
  available_quantity: number;
  category: string;
  location: string;
  is_active: boolean;
}

interface Employee {
  id: string;
  register_number: string | null;
  name: string;
}

interface SelectedTool {
  tool: Tool;
  quantity: number;
}

interface UserEmployeeProfile {
  employee_id: string | null;
  name: string | null;
  nrp: string | null;
}

const getLocalDateTime = (date: Date = new Date()) => {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
};

const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export default function BorrowReturn() {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role === "admin";

  const [tools, setTools] = useState<Tool[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [myEmployee, setMyEmployee] = useState<Employee | null>(null);
  const [employeeMappingError, setEmployeeMappingError] = useState<string | null>(null);
  const [selectedTools, setSelectedTools] = useState<SelectedTool[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [expectedReturnDate, setExpectedReturnDate] = useState("");
  const [notes, setNotes] = useState("");

  const [loadingTools, setLoadingTools] = useState(true);
  const [loadingEmployees, setLoadingEmployees] = useState(false);
  const [lookingUpTool, setLookingUpTool] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [employeeSearch, setEmployeeSearch] = useState("");
  const [showToolScanner, setShowToolScanner] = useState(false);
  const [showToolDropdown, setShowToolDropdown] = useState(false);
  const [showEmployeeDropdown, setShowEmployeeDropdown] = useState(false);
  const [toolSearchFilters, setToolSearchFilters] = useState({
    name: "",
    category: "",
    location: "",
  });

  const toolsRef = useRef<HTMLDivElement>(null);
  const employeesRef = useRef<HTMLDivElement>(null);
  const isSubmittingRef = useRef(false);

  const fetchTools = async () => {
    setLoadingTools(true);
    try {
      const { data, error } = await supabase
        .from("tools")
        .select("id, name, available_quantity, category, location, is_active")
        .eq("is_active", true)
        .gt("available_quantity", 0)
        .order("name", { ascending: true });

      if (error) throw error;
      setTools((data || []) as Tool[]);
    } catch (error) {
      console.error("FETCH AVAILABLE TOOLS ERROR:", error);
      toast.error("Gagal memuat daftar tools tersedia");
    } finally {
      setLoadingTools(false);
    }
  };

  const fetchEmployees = async () => {
    setLoadingEmployees(true);
    try {
      const { data, error } = await supabase
        .from("employees")
        .select("id, name, register_number")
        .order("name", { ascending: true });

      if (error) throw error;
      setEmployees((data || []) as Employee[]);
    } catch (error) {
      console.error("FETCH EMPLOYEES ERROR:", error);
      toast.error("Gagal memuat daftar karyawan");
    } finally {
      setLoadingEmployees(false);
    }
  };

  // User biasa harus dipetakan ke employees.id melalui public.users.employee_id.
  // Tidak menggunakan auth.users.id sebagai employee_id.
  const fetchMyEmployee = async (userId: string) => {
    setMyEmployee(null);
    setEmployeeMappingError(null);

    try {
      const { data: profile, error: profileError } = await supabase
        .from("users")
        .select("employee_id, name, nrp")
        .eq("id", userId)
        .maybeSingle();

      if (profileError) throw profileError;

      const userProfile = profile as UserEmployeeProfile | null;
      if (!userProfile?.employee_id) {
        setEmployeeMappingError(
          "Akun ini belum terhubung dengan data karyawan. Hubungi Administrator untuk memperbarui mapping NRP dan Employee."
        );
        return;
      }

      setMyEmployee({
        id: userProfile.employee_id,
        name: userProfile.name || currentUser?.name || "Employee",
        register_number: userProfile.nrp,
      });
    } catch (error) {
      console.error("FETCH USER EMPLOYEE MAPPING ERROR:", error);
      setEmployeeMappingError(
        "Gagal memeriksa data karyawan akun ini. Pastikan database migration BorrowReturn sudah dijalankan."
      );
    }
  };

  useEffect(() => {
    void fetchTools();

    if (!currentUser?.id) return;

    if (isAdmin) {
      void fetchEmployees();
      setMyEmployee(null);
      setEmployeeMappingError(null);
    } else {
      void fetchMyEmployee(currentUser.id);
      setEmployees([]);
      setSelectedEmployee(null);
    }
    // Intentionally reload only when authenticated identity/role changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, isAdmin]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (toolsRef.current && !toolsRef.current.contains(target)) {
        setShowToolDropdown(false);
      }
      if (employeesRef.current && !employeesRef.current.contains(target)) {
        setShowEmployeeDropdown(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredTools = useMemo(() => {
    const searchName = toolSearchFilters.name.trim().toLowerCase();
    const searchCategory = toolSearchFilters.category.toLowerCase();
    const searchLocation = toolSearchFilters.location.toLowerCase();

    return tools.filter((tool) => {
      const nameMatch = tool.name.toLowerCase().includes(searchName);
      const categoryMatch = !searchCategory || tool.category.toLowerCase() === searchCategory;
      const locationMatch = !searchLocation || tool.location.toLowerCase() === searchLocation;
      const notSelected = !selectedTools.some((selected) => selected.tool.id === tool.id);
      return nameMatch && categoryMatch && locationMatch && notSelected;
    });
  }, [tools, toolSearchFilters, selectedTools]);

  const uniqueCategories = useMemo(
    () => Array.from(new Set(tools.map((tool) => tool.category))).sort(),
    [tools]
  );

  const uniqueLocations = useMemo(
    () => Array.from(new Set(tools.map((tool) => tool.location))).sort(),
    [tools]
  );

  const filteredEmployees = useMemo(() => {
    const search = employeeSearch.trim().toLowerCase();
    return employees.filter(
      (employee) =>
        employee.name.toLowerCase().includes(search) ||
        (employee.register_number || "").toLowerCase().includes(search)
    );
  }, [employees, employeeSearch]);

  const clearToolSearch = () => {
    setToolSearchFilters({ name: "", category: "", location: "" });
  };

  const addTool = (tool: Tool): boolean => {
    if (selectedTools.some((selected) => selected.tool.id === tool.id)) {
      toast("Tool sudah ada di daftar peminjaman.");
      return false;
    }

    setSelectedTools((previous) => [...previous, { tool, quantity: 1 }]);
    clearToolSearch();
    setShowToolDropdown(false);
    return true;
  };

  const removeTool = (toolId: string) => {
    setSelectedTools((previous) => previous.filter((selected) => selected.tool.id !== toolId));
  };

  const updateToolQuantity = (toolId: string, requestedQuantity: number) => {
    if (!Number.isFinite(requestedQuantity)) return;

    setSelectedTools((previous) =>
      previous.map((selected) =>
        selected.tool.id === toolId
          ? {
              ...selected,
              quantity: Math.min(
                Math.max(1, Math.trunc(requestedQuantity)),
                selected.tool.available_quantity
              ),
            }
          : selected
      )
    );
  };

  const handleToolScan = async (result: string) => {
    const cleanResult = result.trim();
    if (!isUuid(cleanResult)) {
      toast.error("Format QR tidak dikenali. QR harus berisi UUID tools.");
      return;
    }

    setLookingUpTool(true);
    try {
      const { data, error } = await supabase
        .from("tools")
        .select("id, name, available_quantity, category, location, is_active")
        .eq("id", cleanResult)
        .eq("is_active", true)
        .gt("available_quantity", 0)
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        toast.error("Tool tidak ditemukan, sudah di-archive, atau stok habis.");
        return;
      }

      const added = addTool(data as Tool);
      setShowToolScanner(false);
      if (added) toast.success(`Berhasil menambahkan: ${data.name}`);
    } catch (error) {
      console.error("SCAN TOOL ERROR:", error);
      toast.error(error instanceof Error ? error.message : "Terjadi kesalahan saat scan");
    } finally {
      setLookingUpTool(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (isSubmittingRef.current) return;
    if (!currentUser?.id) {
      toast.error("Sesi login tidak ditemukan. Silakan login kembali.");
      return;
    }
    if (selectedTools.length === 0) {
      toast.error("Tambahkan minimal satu tools.");
      return;
    }
    if (!expectedReturnDate) {
      toast.error("Tentukan tanggal dan waktu pengembalian.");
      return;
    }

    const expectedDate = new Date(expectedReturnDate);
    if (Number.isNaN(expectedDate.getTime()) || expectedDate.getTime() <= Date.now()) {
      toast.error("Tanggal pengembalian harus lebih besar dari waktu sekarang.");
      return;
    }

    const borrower = isAdmin ? selectedEmployee : myEmployee;
    if (!borrower) {
      toast.error(
        isAdmin
          ? "Pilih karyawan yang akan meminjam tools."
          : employeeMappingError || "Akun belum terhubung dengan data karyawan."
      );
      return;
    }

    const invalidItem = selectedTools.find(
      (selected) =>
        !Number.isInteger(selected.quantity) ||
        selected.quantity < 1 ||
        selected.quantity > selected.tool.available_quantity
    );
    if (invalidItem) {
      toast.error(`Jumlah ${invalidItem.tool.name} tidak valid. Perbarui pilihan tools.`);
      await fetchTools();
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      const items = selectedTools.map((selected) => ({
        tool_id: selected.tool.id,
        quantity: selected.quantity,
      }));

      const { data, error } = await supabase.rpc("create_tool_loans", {
        p_employee_id: borrower.id,
        p_expected_return_at: expectedDate.toISOString(),
        p_notes: notes.trim() || null,
        p_items: items,
      });

      if (error) throw error;

      const createdCount = typeof data === "number" ? data : selectedTools.length;
      toast.success(`${createdCount} transaksi peminjaman berhasil dibuat.`);

      setSelectedTools([]);
      if (isAdmin) setSelectedEmployee(null);
      setExpectedReturnDate("");
      setNotes("");
      setEmployeeSearch("");
      await fetchTools();
    } catch (error) {
      console.error("CREATE TOOL LOANS ERROR:", error);
      toast.error(
        error instanceof Error
          ? `Gagal membuat peminjaman: ${error.message}`
          : "Gagal membuat peminjaman. Periksa koneksi dan database."
      );
      // Refresh saldo lokal karena stok dapat berubah sejak daftar tools dimuat.
      await fetchTools();
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const borrowerForDisplay = isAdmin ? selectedEmployee : myEmployee;

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6 space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-900">Create New Loan</h2>
        <p className="mt-1 text-sm text-gray-500">
          Select tools, confirm borrower, and set the expected return date.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* TOOLS SELECTION */}
        <div ref={toolsRef}>
          <label className="block text-sm font-medium text-gray-700">Add Tools</label>
          <div className="mt-1 relative space-y-2">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 h-5 w-5" />
                <input
                  type="text"
                  placeholder="Search tools by name..."
                  value={toolSearchFilters.name}
                  onChange={(event) => {
                    setToolSearchFilters((previous) => ({ ...previous, name: event.target.value }));
                    setShowToolDropdown(true);
                  }}
                  onFocus={() => setShowToolDropdown(true)}
                  className="block w-full rounded-md border border-gray-300 pl-10 pr-4 py-2 focus:border-blue-500 focus:ring-blue-500"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowToolScanner(true)}
                disabled={isSubmitting || lookingUpTool}
                className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
              >
                {lookingUpTool ? <Loader2 className="h-5 w-5 animate-spin" /> : <QrCode className="h-5 w-5" />}
                Scan
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={toolSearchFilters.category}
                onChange={(event) => {
                  setToolSearchFilters((previous) => ({ ...previous, category: event.target.value }));
                  setShowToolDropdown(true);
                }}
                className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-blue-500"
              >
                <option value="">All Categories</option>
                {uniqueCategories.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
              <select
                value={toolSearchFilters.location}
                onChange={(event) => {
                  setToolSearchFilters((previous) => ({ ...previous, location: event.target.value }));
                  setShowToolDropdown(true);
                }}
                className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-blue-500"
              >
                <option value="">All Locations</option>
                {uniqueLocations.map((location) => (
                  <option key={location} value={location}>{location}</option>
                ))}
              </select>
            </div>

            {showToolDropdown && (
              <div className="absolute z-20 top-full mt-1 w-full max-h-64 overflow-auto bg-white border border-gray-200 rounded-md shadow-lg">
                {loadingTools ? (
                  <div className="p-4 text-center text-sm text-gray-500">Loading tools...</div>
                ) : filteredTools.length > 0 ? (
                  filteredTools.map((tool) => (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => addTool(tool)}
                      className="block w-full p-3 text-left hover:bg-gray-50 border-b last:border-b-0"
                    >
                      <span className="block font-medium text-gray-900">{tool.name}</span>
                      <span className="block text-xs text-gray-500 mt-1">
                        {tool.category} · {tool.location} · Available: {tool.available_quantity}
                      </span>
                    </button>
                  ))
                ) : (
                  <div className="p-4 text-center text-sm text-gray-500">
                    Tidak ada tools yang sesuai atau semua hasil sudah dipilih.
                  </div>
                )}
              </div>
            )}
          </div>
          {loadingTools && tools.length === 0 && (
            <p className="mt-2 text-xs text-gray-500">Memuat daftar tools...</p>
          )}
        </div>

        {/* SELECTED TOOLS */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-gray-900">Selected Tools</h3>
            <span className="text-xs text-gray-500">{selectedTools.length} jenis tools</span>
          </div>
          {selectedTools.length === 0 ? (
            <div className="border border-dashed border-gray-300 rounded-lg p-6 text-center text-sm text-gray-500">
              Belum ada tools dipilih. Cari tools atau gunakan QR scanner.
            </div>
          ) : (
            selectedTools.map((selected) => (
              <div
                key={selected.tool.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-gray-50 rounded-md border"
              >
                <div className="min-w-0">
                  <p className="font-medium text-gray-900">{selected.tool.name}</p>
                  <p className="text-xs text-gray-500 mt-1">
                    {selected.tool.category} · {selected.tool.location}
                  </p>
                  <p className="text-xs text-gray-500">
                    Available now: {selected.tool.available_quantity}
                  </p>
                </div>
                <div className="flex items-center gap-2 self-end sm:self-auto">
                  <button
                    type="button"
                    onClick={() => updateToolQuantity(selected.tool.id, selected.quantity - 1)}
                    disabled={selected.quantity <= 1 || isSubmitting}
                    className="p-2 text-gray-600 hover:text-gray-900 disabled:opacity-40"
                    aria-label={`Kurangi jumlah ${selected.tool.name}`}
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    type="number"
                    value={selected.quantity}
                    min={1}
                    max={selected.tool.available_quantity}
                    disabled={isSubmitting}
                    onChange={(event) => updateToolQuantity(selected.tool.id, Number(event.target.value))}
                    className="w-16 text-center rounded-md border border-gray-300 py-1.5"
                    aria-label={`Jumlah ${selected.tool.name}`}
                  />
                  <button
                    type="button"
                    onClick={() => updateToolQuantity(selected.tool.id, selected.quantity + 1)}
                    disabled={selected.quantity >= selected.tool.available_quantity || isSubmitting}
                    className="p-2 text-gray-600 hover:text-gray-900 disabled:opacity-40"
                    aria-label={`Tambah jumlah ${selected.tool.name}`}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeTool(selected.tool.id)}
                    disabled={isSubmitting}
                    className="p-2 text-red-600 hover:text-red-800 disabled:opacity-40"
                    aria-label={`Hapus ${selected.tool.name} dari daftar`}
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </section>

        {/* BORROWER */}
        {isAdmin ? (
          <div ref={employeesRef}>
            <label className="block text-sm font-medium text-gray-700">Employee (Borrower)</label>
            <div className="relative mt-1">
              <input
                type="text"
                placeholder="Search employee name or NRP..."
                value={employeeSearch}
                onChange={(event) => {
                  setEmployeeSearch(event.target.value);
                  setShowEmployeeDropdown(true);
                }}
                onFocus={() => setShowEmployeeDropdown(true)}
                className="block w-full rounded-md border border-gray-300 px-4 py-2 focus:border-blue-500 focus:ring-blue-500"
              />
              {selectedEmployee ? (
                <div className="mt-2 p-3 bg-blue-50 rounded-md border border-blue-200 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-blue-900">{selectedEmployee.name}</p>
                    <p className="text-sm text-blue-700">NRP: {selectedEmployee.register_number || "-"}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEmployee(null);
                      setEmployeeSearch("");
                      setShowEmployeeDropdown(true);
                    }}
                    disabled={isSubmitting}
                    className="text-sm text-red-600 hover:text-red-800 font-medium"
                  >
                    Change
                  </button>
                </div>
              ) : (
                showEmployeeDropdown && (
                  <ul className="absolute z-20 w-full max-h-56 overflow-auto bg-white border border-gray-200 rounded-md shadow-lg mt-1">
                    {loadingEmployees ? (
                      <li className="p-3 text-sm text-gray-500">Loading employees...</li>
                    ) : filteredEmployees.length > 0 ? (
                      filteredEmployees.map((employee) => (
                        <li key={employee.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEmployee(employee);
                              setShowEmployeeDropdown(false);
                            }}
                            className="w-full text-left p-3 hover:bg-gray-50 border-b last:border-b-0"
                          >
                            <span className="block font-medium">{employee.name}</span>
                            <span className="block text-xs text-gray-500">NRP: {employee.register_number || "-"}</span>
                          </button>
                        </li>
                      ))
                    ) : (
                      <li className="p-3 text-sm text-gray-500">Karyawan tidak ditemukan.</li>
                    )}
                  </ul>
                )
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-md border border-gray-200 bg-gray-50 p-4">
            <div className="flex items-center gap-2 mb-2">
              <UserRound className="h-4 w-4 text-gray-500" />
              <label className="text-sm font-medium text-gray-700">Borrower</label>
            </div>
            {myEmployee ? (
              <>
                <p className="font-semibold text-gray-900">{myEmployee.name}</p>
                <p className="text-sm text-gray-500">NRP: {myEmployee.register_number || "-"}</p>
              </>
            ) : (
              <div className="flex items-start gap-2 text-sm text-amber-800">
                <AlertCircle className="h-5 w-5 shrink-0" />
                <span>{employeeMappingError || "Memeriksa hubungan akun dengan data karyawan..."}</span>
              </div>
            )}
          </div>
        )}

        {/* EXPECTED RETURN */}
        <div>
          <label className="block text-sm font-medium text-gray-700">Expected Return Date</label>
          <input
            type="datetime-local"
            value={expectedReturnDate}
            min={getLocalDateTime()}
            onChange={(event) => setExpectedReturnDate(event.target.value)}
            required
            disabled={isSubmitting}
            className="mt-1 block w-full rounded-md border border-gray-300 px-4 py-2 focus:border-blue-500 focus:ring-blue-500"
          />
        </div>

        {/* NOTES */}
        <div>
          <label className="block text-sm font-medium text-gray-700">Notes</label>
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={3}
            disabled={isSubmitting}
            placeholder="Optional loan notes..."
            className="mt-1 block w-full rounded-md border border-gray-300 px-4 py-2 focus:border-blue-500 focus:ring-blue-500"
          />
        </div>

        <button
          type="submit"
          disabled={
            isSubmitting ||
            selectedTools.length === 0 ||
            !expectedReturnDate ||
            (isAdmin ? !selectedEmployee : !myEmployee)
          }
          className="w-full flex justify-center items-center gap-2 py-2.5 px-4 rounded-md text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 disabled:bg-gray-400 disabled:cursor-not-allowed"
        >
          {isSubmitting ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
          {isSubmitting ? "Processing Loan..." : "Create Loan"}
        </button>
      </form>

      {/* Scanner deliberately stays OUTSIDE the form so its close button cannot submit a loan. */}
      {showToolScanner && (
        <BarcodeScanner
          onScan={handleToolScan}
          onClose={() => setShowToolScanner(false)}
        />
      )}
    </div>
  );
}
