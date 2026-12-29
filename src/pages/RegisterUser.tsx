// src/pages/RegisterUser.tsx
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FunctionsHttpError } from "@supabase/supabase-js";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Search,
  UserRound,
  UserPlus,
} from "lucide-react";
import toast from "react-hot-toast";
import { supabase } from "@/lib/supabase";

type EmployeeAccountStatus =
  | "available"
  | "has_account"
  | "profile_review"
  | "missing_nrp";

interface EmployeeOption {
  id: string;
  name: string;
  register_number: string | null;
  position: string;
  department: string;
  account_status: EmployeeAccountStatus;
  existing_account_email?: string | null;
  existing_account_role?: string | null;
  related_profile_count?: number;
}

interface RegisterResponse {
  success: boolean;
  error?: string;
  code?: string;
  message?: string;
  userId?: string;
  employee?: {
    id: string;
    name: string;
    register_number: string;
  };
  email?: string;
  role?: string;
}

const ROLE_OPTIONS = [
  { value: "mechanic", label: "Mechanic" },
  { value: "group_leader", label: "Group Leader" },
  { value: "planner", label: "Planner" },
  { value: "supervisor", label: "Supervisor" },
  { value: "superintendent", label: "Superintendent" },
  { value: "engineer", label: "Engineer" },
  { value: "admin", label: "Admin" },
  { value: "SM", label: "Supply Management (SM)" },
  { value: "tool_keeper", label: "Tool Keeper" },
];

const getFunctionError = async (error: unknown): Promise<string> => {
  if (error instanceof FunctionsHttpError) {
    const body = await error.context.json().catch(() => null);
    return body?.error || body?.message || error.message;
  }

  if (error instanceof Error) return error.message;
  return "Terjadi kesalahan pada proses registrasi.";
};

const statusLabel: Record<EmployeeAccountStatus, string> = {
  available: "Belum memiliki akun",
  has_account: "Sudah memiliki akun",
  profile_review: "Perlu pemeriksaan profil lama",
  missing_nrp: "NRP belum tersedia",
};

export default function RegisterUser() {
  const navigate = useNavigate();

  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [employeesLoading, setEmployeesLoading] = useState(true);
  const [employeesError, setEmployeesError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState("mechanic");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const selectedEmployee = useMemo(
    () => employees.find((employee) => employee.id === selectedEmployeeId) || null,
    [employees, selectedEmployeeId]
  );

  const filteredEmployees = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return employees;

    return employees.filter((employee) =>
      [
        employee.name,
        employee.register_number || "",
        employee.position,
        employee.department,
      ].some((value) => value.toLowerCase().includes(keyword))
    );
  }, [employees, search]);

  const availableCount = employees.filter((e) => e.account_status === "available").length;
  const reviewCount = employees.filter((e) =>
    e.account_status === "profile_review" || e.account_status === "missing_nrp"
  ).length;
  const existingCount = employees.filter((e) => e.account_status === "has_account").length;

  const loadEmployees = async () => {
    setEmployeesLoading(true);
    setEmployeesError(null);

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) throw sessionError;
      if (!session) throw new Error("Session Admin tidak ditemukan. Silakan login kembali.");

      const { data, error } = await supabase.functions.invoke("register-user", {
        headers: { Authorization: `Bearer ${session.access_token}` },
        body: { action: "list_employees" },
      });

      if (error) throw new Error(await getFunctionError(error));
      if (!data?.success || !Array.isArray(data.employees)) {
        throw new Error(data?.error || "Gagal mengambil daftar Employee.");
      }

      setEmployees(data.employees as EmployeeOption[]);
    } catch (error) {
      const message = await getFunctionError(error);
      console.error("LOAD REGISTRATION EMPLOYEES ERROR:", error);
      setEmployeesError(message);
    } finally {
      setEmployeesLoading(false);
    }
  };

  useEffect(() => {
    void loadEmployees();
    // Load once when the page opens. The server independently verifies Admin access.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    if (!selectedEmployee) {
      setFormError("Pilih Employee terlebih dahulu.");
      return;
    }

    if (selectedEmployee.account_status !== "available") {
      setFormError("Employee ini belum dapat didaftarkan. Periksa status akun atau data Employee terlebih dahulu.");
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      setFormError("Email dan password wajib diisi.");
      return;
    }

    setSubmitting(true);

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) throw sessionError;
      if (!session) throw new Error("Session Admin tidak ditemukan. Silakan login kembali.");

      const { data, error } = await supabase.functions.invoke<RegisterResponse>(
        "register-user",
        {
          headers: { Authorization: `Bearer ${session.access_token}` },
          body: {
            action: "register",
            employee_id: selectedEmployee.id,
            email: normalizedEmail,
            password,
            username: username.trim() || null,
            role,
          },
        }
      );

      if (error) throw new Error(await getFunctionError(error));
      if (!data?.success) throw new Error(data?.error || "Registrasi pengguna gagal.");

      toast.success(
        `Akun ${data.employee?.name || selectedEmployee.name} berhasil dibuat.`
      );
      navigate(-1);
    } catch (error) {
      const message = await getFunctionError(error);
      console.error("REGISTER USER ERROR:", error);
      setFormError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Register User</h1>
        <p className="mt-1 text-sm text-gray-500">
          Buat akun MSM untuk karyawan yang sudah terdaftar di Employee Master.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border bg-white p-4">
          <p className="text-sm text-gray-500">Belum memiliki akun</p>
          <p className="mt-1 text-2xl font-semibold text-green-700">{availableCount}</p>
        </div>
        <div className="rounded-lg border bg-white p-4">
          <p className="text-sm text-gray-500">Sudah memiliki akun</p>
          <p className="mt-1 text-2xl font-semibold text-gray-800">{existingCount}</p>
        </div>
        <div className="rounded-lg border bg-white p-4">
          <p className="text-sm text-gray-500">Perlu pemeriksaan</p>
          <p className="mt-1 text-2xl font-semibold text-amber-700">{reviewCount}</p>
        </div>
      </div>

      <section className="rounded-xl border bg-white p-4 shadow-sm md:p-5">
        <div className="mb-4 flex items-center gap-2">
          <UserRound className="h-5 w-5 text-gray-600" />
          <h2 className="font-semibold text-gray-900">1. Pilih Employee</h2>
        </div>

        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari nama, NRP, posisi, atau department..."
            className="w-full rounded-lg border border-gray-300 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            disabled={employeesLoading || submitting}
          />
        </div>

        {employeesLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Memuat Employee Master...
          </div>
        ) : employeesError ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{employeesError}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadEmployees()}
              className="mt-3 rounded-md border border-red-300 px-3 py-1.5 text-xs font-medium hover:bg-red-100"
            >
              Coba lagi
            </button>
          </div>
        ) : filteredEmployees.length === 0 ? (
          <div className="py-8 text-center text-sm text-gray-500">
            Employee tidak ditemukan.
          </div>
        ) : (
          <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {filteredEmployees.map((employee) => {
              const selectable = employee.account_status === "available";
              const selected = selectedEmployeeId === employee.id;

              return (
                <button
                  key={employee.id}
                  type="button"
                  disabled={!selectable || submitting}
                  onClick={() => {
                    setSelectedEmployeeId(employee.id);
                    setFormError(null);
                  }}
                  className={`flex w-full items-start justify-between gap-3 rounded-lg border p-3 text-left transition ${
                    selected
                      ? "border-blue-500 bg-blue-50 ring-1 ring-blue-200"
                      : selectable
                        ? "border-gray-200 hover:border-blue-300 hover:bg-gray-50"
                        : "cursor-not-allowed border-gray-100 bg-gray-50 opacity-75"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-medium text-gray-900">{employee.name}</div>
                    <div className="mt-0.5 text-xs text-gray-500">
                      NRP: {employee.register_number || "Belum tersedia"}
                    </div>
                    <div className="text-xs text-gray-500">
                      {[employee.position, employee.department].filter(Boolean).join(" · ") || "-"}
                    </div>
                    {employee.existing_account_email && (
                      <div className="mt-1 text-xs text-gray-500">
                        Akun: {employee.existing_account_email}
                      </div>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-medium ${
                      employee.account_status === "available"
                        ? "bg-green-100 text-green-700"
                        : employee.account_status === "has_account"
                          ? "bg-gray-200 text-gray-700"
                          : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {statusLabel[employee.account_status]}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <p className="mt-3 text-xs text-gray-500">
          Employee yang sudah memiliki profil dengan NRP sama, belum memiliki NRP, atau memiliki mapping yang perlu diperiksa tidak dapat dipilih untuk registrasi baru.
        </p>
      </section>

      <form onSubmit={handleSubmit} className="rounded-xl border bg-white p-4 shadow-sm md:p-5">
        <div className="mb-4 flex items-center gap-2">
          <UserPlus className="h-5 w-5 text-gray-600" />
          <h2 className="font-semibold text-gray-900">2. Data Akun Aplikasi</h2>
        </div>

        {selectedEmployee ? (
          <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3">
            <div className="flex items-center gap-2 text-sm font-medium text-green-800">
              <CheckCircle2 className="h-4 w-4" /> Employee dipilih
            </div>
            <div className="mt-1 font-semibold text-gray-900">{selectedEmployee.name}</div>
            <div className="text-sm text-gray-600">
              {selectedEmployee.register_number} · {selectedEmployee.department} · {selectedEmployee.position}
            </div>
            <div className="mt-1 text-xs text-green-800">
              Nama, NRP, dan Employee ID akan diambil dari Employee Master.
            </div>
          </div>
        ) : (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Pilih Employee terlebih dahulu. Nama dan NRP tidak diinput ulang pada form ini.
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="register-email" className="mb-1 block text-sm font-medium text-gray-700">
              Email Login <span className="text-red-500">*</span>
            </label>
            <input
              id="register-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="nama@sjr.co.id"
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div>
            <label htmlFor="register-username" className="mb-1 block text-sm font-medium text-gray-700">
              Username (opsional)
            </label>
            <input
              id="register-username"
              type="text"
              autoComplete="off"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Username legacy, bila masih diperlukan"
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div>
            <label htmlFor="register-password" className="mb-1 block text-sm font-medium text-gray-700">
              Password Awal <span className="text-red-500">*</span>
            </label>
            <input
              id="register-password"
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Masukkan password awal"
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div>
            <label htmlFor="register-role" className="mb-1 block text-sm font-medium text-gray-700">
              Application Role <span className="text-red-500">*</span>
            </label>
            <select
              id="register-role"
              value={role}
              onChange={(event) => setRole(event.target.value)}
              required
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              {ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs text-blue-800">
          Akun dibuat melalui Supabase Auth oleh Admin. Konfirmasi email otomatis disetujui oleh proses registrasi Admin saat ini. Password awal harus disampaikan kepada karyawan melalui jalur yang aman.
        </div>

        {formError && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <div className="mt-6 flex flex-col-reverse justify-end gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => navigate(-1)}
            disabled={submitting}
            className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={submitting || !selectedEmployee || selectedEmployee.account_status !== "available"}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            {submitting ? "Mendaftarkan..." : "Buat Akun User"}
          </button>
        </div>
      </form>
    </div>
  );
}
