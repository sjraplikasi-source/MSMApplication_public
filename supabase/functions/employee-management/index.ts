import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

type JsonObject = Record<string, unknown>;
type EmploymentStatus = "active" | "pending_review" | "inactive" | "resigned" | "terminated";
type EmploymentType = "employee" | "contractor" | "unclassified";

const ALLOWED_STATUSES = new Set<EmploymentStatus>([
  "active",
  "pending_review",
  "inactive",
  "resigned",
  "terminated",
]);
const ALLOWED_TYPES = new Set<EmploymentType>(["employee", "contractor", "unclassified"]);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: JsonObject, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getDefaultKey(dictionaryEnv: string, legacyEnv: string): string | null {
  const dictionary = Deno.env.get(dictionaryEnv);
  if (dictionary) {
    try {
      const parsed = JSON.parse(dictionary);
      if (parsed && typeof parsed.default === "string") return parsed.default;
    } catch {
      console.error(`Invalid configuration: ${dictionaryEnv}`);
    }
  }
  return Deno.env.get(legacyEnv) || null;
}

function normalizeNrp(value: unknown): string {
  return String(value ?? "").trim().toUpperCase();
}

function isTestNrp(value: unknown): boolean {
  return normalizeNrp(value) === "ADMIN001";
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function cleanOptional(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim();
  return cleaned || null;
}

function isValidDateOrNull(value: string | null): boolean {
  if (value === null) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

async function requireAdmin(
  req: Request,
  supabaseUrl: string,
  publishableKey: string,
  secretKey: string,
) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !/^Bearer\s+/i.test(authHeader)) {
    return { response: jsonResponse({ success: false, code: "SESSION_MISSING", error: "Session Admin tidak ditemukan. Silakan login kembali." }, 401) };
  }

  const accessToken = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!accessToken) {
    return { response: jsonResponse({ success: false, code: "SESSION_MISSING", error: "Access token kosong." }, 401) };
  }

  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(accessToken);
  if (authError || !authData.user) {
    return { response: jsonResponse({ success: false, code: "SESSION_INVALID", error: "Session tidak valid atau sudah kedaluwarsa." }, 401) };
  }

  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });

  const { data: profile, error: profileError } = await adminClient
    .from("users")
    .select("id, role")
    .eq("id", authData.user.id)
    .maybeSingle();

  if (profileError) {
    console.error("EMPLOYEE MANAGEMENT ADMIN CHECK ERROR:", profileError.message);
    return { response: jsonResponse({ success: false, code: "ADMIN_CHECK_FAILED", error: "Gagal memeriksa hak akses Admin." }, 500) };
  }

  if (String(profile?.role || "").trim().toLowerCase() !== "admin") {
    return { response: jsonResponse({ success: false, code: "FORBIDDEN", error: "Akses ditolak. Hanya Admin yang dapat mengelola Employee Master." }, 403) };
  }

  return { adminClient, callerId: authData.user.id };
}

async function loadEmployeeRows(adminClient: ReturnType<typeof createClient>) {
  const [{ data: employeeRows, error: employeeError }, { data: profileRows, error: profileError }] = await Promise.all([
    adminClient
      .from("employees")
      .select("id, register_number, name, position, department, employment_type, employment_status, vendor_name, employment_start_date, employment_end_date, created_at")
      .order("name", { ascending: true }),
    adminClient
      .from("users")
      .select("id, email, name, nrp, role, employee_id"),
  ]);

  if (employeeError) throw new Error(`Gagal mengambil Employee Master: ${employeeError.message}`);
  if (profileError) throw new Error(`Gagal memeriksa akun aplikasi: ${profileError.message}`);

  const profiles = profileRows || [];
  const employees = (employeeRows || []).map((employee: Record<string, unknown>) => {
    const linkedProfiles = profiles.filter((profile: Record<string, unknown>) => profile.employee_id === employee.id);
    const nrpKey = normalizeNrp(employee.register_number);
    const sameNrpProfiles = nrpKey && !isTestNrp(nrpKey)
      ? profiles.filter((profile: Record<string, unknown>) => normalizeNrp(profile.nrp) === nrpKey)
      : [];
    const profile = linkedProfiles[0] || sameNrpProfiles[0] || null;

    let accountStatus: "has_account" | "profile_review" | "no_account" = "no_account";
    if (linkedProfiles.length > 0) accountStatus = "has_account";
    else if (sameNrpProfiles.length > 0) accountStatus = "profile_review";

    return {
      ...employee,
      account_status: accountStatus,
      account_email: profile?.email || null,
      account_role: profile?.role || null,
      account_profile_id: profile?.id || null,
    };
  });

  return employees;
}

function parseEmployeePayload(body: JsonObject) {
  const name = cleanOptional(body.name);
  const registerNumber = cleanOptional(body.register_number);
  const position = cleanOptional(body.position);
  const department = cleanOptional(body.department);
  const employmentType = String(body.employment_type || "unclassified") as EmploymentType;
  const employmentStatus = String(body.employment_status || "pending_review") as EmploymentStatus;
  const vendorName = cleanOptional(body.vendor_name);
  const employmentStartDate = cleanOptional(body.employment_start_date);
  const employmentEndDate = cleanOptional(body.employment_end_date);

  if (!name || !position || !department) {
    return { error: "Nama, posisi, dan department wajib diisi." };
  }
  if (name.length > 150 || position.length > 120 || department.length > 120) {
    return { error: "Panjang nama, posisi, atau department melebihi batas yang diizinkan." };
  }
  if (registerNumber && registerNumber.length > 50) {
    return { error: "NRP maksimal 50 karakter." };
  }
  if (registerNumber && !/^[A-Za-z0-9]+$/.test(registerNumber)) {
    return { error: "NRP hanya boleh berisi huruf dan angka tanpa spasi atau simbol." };
  }
  if (!ALLOWED_TYPES.has(employmentType)) {
    return { error: "Jenis hubungan kerja tidak valid." };
  }
  if (!ALLOWED_STATUSES.has(employmentStatus)) {
    return { error: "Status kepegawaian tidak valid." };
  }
  if (employmentStatus === "active" && employmentType === "unclassified") {
    return { error: "Employee harus diklasifikasikan sebagai Employee atau Contractor sebelum dapat berstatus Active." };
  }
  if (employmentType === "contractor" && !vendorName) {
    return { error: "Nama vendor wajib diisi untuk employee dengan tipe Contractor." };
  }
  if (!isValidDateOrNull(employmentStartDate) || !isValidDateOrNull(employmentEndDate)) {
    return { error: "Format tanggal tidak valid. Gunakan format YYYY-MM-DD." };
  }
  if (employmentStartDate && employmentEndDate && employmentEndDate < employmentStartDate) {
    return { error: "Tanggal akhir hubungan kerja tidak boleh lebih awal dari tanggal mulai." };
  }

  return {
    payload: {
      name,
      register_number: registerNumber,
      position,
      department,
      employment_type: employmentType,
      employment_status: employmentStatus,
      vendor_name: employmentType === "contractor" ? vendorName : null,
      employment_start_date: employmentStartDate,
      employment_end_date: employmentEndDate,
      // Kolom employees.role adalah kolom legacy NOT NULL; database memberi default 'user'.
      // Tidak digunakan sebagai Application Role.
    },
  };
}

async function ensureNrpNotDuplicated(
  adminClient: ReturnType<typeof createClient>,
  registerNumber: string | null,
  excludeEmployeeId?: string,
) {
  if (!registerNumber || isTestNrp(registerNumber)) return null;

  const { data, error } = await adminClient
    .from("employees")
    .select("id, register_number, name")
    .not("register_number", "is", null);

  if (error) throw new Error(`Gagal memeriksa duplikasi NRP: ${error.message}`);

  const duplicate = (data || []).find((row: Record<string, unknown>) =>
    row.id !== excludeEmployeeId && normalizeNrp(row.register_number) === normalizeNrp(registerNumber)
  );

  return duplicate || null;
}

async function createEmployee(adminClient: ReturnType<typeof createClient>, body: JsonObject) {
  const parsed = parseEmployeePayload(body);
  if ("error" in parsed) return jsonResponse({ success: false, code: "INVALID_EMPLOYEE_DATA", error: parsed.error }, 400);

  const duplicate = await ensureNrpNotDuplicated(adminClient, parsed.payload.register_number);
  if (duplicate) {
    return jsonResponse({
      success: false,
      code: "DUPLICATE_NRP",
      error: `NRP ${parsed.payload.register_number} sudah digunakan oleh ${duplicate.name}.`,
    }, 409);
  }

  const { data, error } = await adminClient
    .from("employees")
    .insert(parsed.payload)
    .select("id, register_number, name, position, department, employment_type, employment_status, vendor_name, employment_start_date, employment_end_date, created_at")
    .single();

  if (error) {
    console.error("CREATE EMPLOYEE ERROR:", error.message);
    if (error.code === "23505") {
      return jsonResponse({ success: false, code: "DUPLICATE_NRP", error: "NRP sudah digunakan oleh Employee lain. Perbarui NRP dan coba kembali." }, 409);
    }
    return jsonResponse({ success: false, code: "EMPLOYEE_CREATE_FAILED", error: `Gagal menambahkan Employee: ${error.message}` }, 500);
  }

  return jsonResponse({ success: true, message: "Employee berhasil ditambahkan.", employee: data }, 201);
}

async function updateEmployee(adminClient: ReturnType<typeof createClient>, body: JsonObject) {
  const employeeId = typeof body.id === "string" ? body.id.trim() : "";
  if (!isUuid(employeeId)) {
    return jsonResponse({ success: false, code: "INVALID_EMPLOYEE_ID", error: "ID Employee tidak valid." }, 400);
  }

  const parsed = parseEmployeePayload(body);
  if ("error" in parsed) return jsonResponse({ success: false, code: "INVALID_EMPLOYEE_DATA", error: parsed.error }, 400);

  const { data: existing, error: existingError } = await adminClient
    .from("employees")
    .select("id")
    .eq("id", employeeId)
    .maybeSingle();

  if (existingError) throw new Error(`Gagal memeriksa Employee: ${existingError.message}`);
  if (!existing) return jsonResponse({ success: false, code: "EMPLOYEE_NOT_FOUND", error: "Employee tidak ditemukan." }, 404);

  const duplicate = await ensureNrpNotDuplicated(adminClient, parsed.payload.register_number, employeeId);
  if (duplicate) {
    return jsonResponse({
      success: false,
      code: "DUPLICATE_NRP",
      error: `NRP ${parsed.payload.register_number} sudah digunakan oleh ${duplicate.name}.`,
    }, 409);
  }

  const { data, error } = await adminClient
    .from("employees")
    .update(parsed.payload)
    .eq("id", employeeId)
    .select("id, register_number, name, position, department, employment_type, employment_status, vendor_name, employment_start_date, employment_end_date, created_at")
    .single();

  if (error) {
    console.error("UPDATE EMPLOYEE ERROR:", error.message);
    if (error.code === "23505") {
      return jsonResponse({ success: false, code: "DUPLICATE_NRP", error: "NRP sudah digunakan oleh Employee lain. Perbarui NRP dan coba kembali." }, 409);
    }
    return jsonResponse({ success: false, code: "EMPLOYEE_UPDATE_FAILED", error: `Gagal memperbarui Employee: ${error.message}` }, 500);
  }

  return jsonResponse({
    success: true,
    message: "Data Employee berhasil diperbarui.",
    employee: data,
    note: "Perubahan status kepegawaian tidak otomatis menonaktifkan akun Supabase Auth yang sudah ada.",
  });
}

export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return jsonResponse({ success: false, error: "Method not allowed." }, 405);

    try {
      const supabaseUrl = Deno.env.get("SUPABASE_URL");
      const publishableKey = getDefaultKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
      const secretKey = getDefaultKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
      if (!supabaseUrl || !publishableKey || !secretKey) {
        return jsonResponse({ success: false, error: "Konfigurasi backend Supabase belum lengkap." }, 500);
      }

      const auth = await requireAdmin(req, supabaseUrl, publishableKey, secretKey);
      if ("response" in auth) return auth.response;

      const body = await req.json().catch(() => null);
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return jsonResponse({ success: false, code: "INVALID_REQUEST", error: "Format request tidak valid." }, 400);
      }

      const action = typeof body.action === "string" ? body.action : "list";
      if (action === "list") {
        const employees = await loadEmployeeRows(auth.adminClient);
        return jsonResponse({ success: true, employees });
      }
      if (action === "create") return await createEmployee(auth.adminClient, body as JsonObject);
      if (action === "update") return await updateEmployee(auth.adminClient, body as JsonObject);

      return jsonResponse({ success: false, code: "INVALID_ACTION", error: "Action Employee Management tidak dikenal." }, 400);
    } catch (error) {
      console.error("EMPLOYEE MANAGEMENT EDGE FUNCTION ERROR:", error);
      return jsonResponse({
        success: false,
        error: error instanceof Error ? error.message : "Terjadi kesalahan internal Employee Management.",
      }, 500);
    }
  },
};
