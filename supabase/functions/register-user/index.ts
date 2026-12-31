import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_ROLES = new Set([
  "mechanic",
  "group_leader",
  "planner",
  "supervisor",
  "superintendent",
  "engineer",
  "admin",
  "SM",
  "tool_keeper",
]);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type JsonObject = Record<string, unknown>;
type AccountStatus = "available" | "has_account" | "profile_review" | "missing_nrp";

interface EmployeeRow {
  id: string;
  name: string;
  register_number: string | null;
  position: string;
  department: string;
  employment_status: string;
  employment_type: string;
}

interface UserProfileRow {
  id: string;
  email: string;
  name: string;
  nrp: string | null;
  role: string;
  employee_id: string | null;
}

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

function normalizeNrp(value: string | null | undefined): string {
  return String(value ?? "").trim().toUpperCase();
}

function isPlaceholderNrp(value: string | null | undefined): boolean {
  const nrp = normalizeNrp(value);
  return !nrp || ["0", "ADMIN", "000000", "0000000", "ADMIN001"].includes(nrp);
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function findAuthUserByEmail(adminClient: ReturnType<typeof createClient>, email: string) {
  const perPage = 1000;
  const maxPages = 100;

  for (let page = 1; page <= maxPages; page += 1) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`Gagal memeriksa email Authentication: ${error.message}`);

    const found = data.users.find(
      (user) => String(user.email || "").trim().toLowerCase() === email
    );
    if (found) return found;
    if (data.users.length < perPage) return null;
  }

  throw new Error("Pemeriksaan akun Authentication melewati batas halaman. Hubungi Administrator.");
}

async function requireAdmin(req: Request, supabaseUrl: string, publishableKey: string, secretKey: string) {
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
    console.error("ADMIN PROFILE CHECK ERROR:", profileError.message);
    return { response: jsonResponse({ success: false, code: "ADMIN_CHECK_FAILED", error: "Gagal memeriksa hak akses Admin." }, 500) };
  }

  if (String(profile?.role || "").trim() !== "admin") {
    return { response: jsonResponse({ success: false, code: "FORBIDDEN", error: "Akses ditolak. Hanya Admin yang dapat mengelola registrasi pengguna." }, 403) };
  }

  return { adminClient, callerId: authData.user.id };
}

async function listEmployees(adminClient: ReturnType<typeof createClient>) {
  const [{ data: employeeRows, error: employeeError }, { data: profileRows, error: profileError }] = await Promise.all([
    adminClient
      .from("employees")
      .select("id, name, register_number, position, department, employment_status, employment_type")
      .eq("employment_status", "active")
      .in("employment_type", ["employee", "contractor"])
      .order("name", { ascending: true }),
    adminClient
      .from("users")
      .select("id, email, name, nrp, role, employee_id"),
  ]);

  if (employeeError) throw new Error(`Gagal mengambil Employee Master: ${employeeError.message}`);
  if (profileError) throw new Error(`Gagal memeriksa profil akun: ${profileError.message}`);

  const employees = (employeeRows || []) as EmployeeRow[];
  const profiles = (profileRows || []) as UserProfileRow[];

  const result = employees.map((employee) => {
    const employeeProfiles = profiles.filter((profile) => profile.employee_id === employee.id);
    const nrp = normalizeNrp(employee.register_number);
    // ADMIN001/admin001 adalah NRP testing dan tidak ikut matching profil.
    const sameNrpProfiles = nrp && !isPlaceholderNrp(employee.register_number)
      ? profiles.filter((profile) => normalizeNrp(profile.nrp) === nrp)
      : [];

    let accountStatus: AccountStatus = "available";
    let existingProfile: UserProfileRow | undefined;

    if (employeeProfiles.length > 0) {
      accountStatus = "has_account";
      existingProfile = employeeProfiles[0];
    } else if (isPlaceholderNrp(employee.register_number)) {
      accountStatus = "missing_nrp";
    } else if (sameNrpProfiles.length > 0) {
      accountStatus = "profile_review";
      existingProfile = sameNrpProfiles[0];
    }

    return {
      ...employee,
      account_status: accountStatus,
      existing_account_email: existingProfile?.email || null,
      existing_account_role: existingProfile?.role || null,
      related_profile_count: Math.max(employeeProfiles.length, sameNrpProfiles.length),
    };
  });

  return result;
}

async function registerUser(adminClient: ReturnType<typeof createClient>, callerId: string, body: JsonObject) {
  const employeeId = typeof body.employee_id === "string" ? body.employee_id.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const role = typeof body.role === "string" ? body.role.trim() : "";

  if (!isUuid(employeeId)) {
    return jsonResponse({ success: false, code: "INVALID_EMPLOYEE_ID", error: "Employee yang dipilih tidak valid. Muat ulang daftar Employee." }, 400);
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonResponse({ success: false, code: "INVALID_EMAIL", error: "Format email login tidak valid." }, 400);
  }
  if (!password) {
    return jsonResponse({ success: false, code: "PASSWORD_REQUIRED", error: "Password awal wajib diisi." }, 400);
  }
  if (!ALLOWED_ROLES.has(role)) {
    return jsonResponse({ success: false, code: "INVALID_ROLE", error: "Application role tidak valid." }, 400);
  }

  const { data: employee, error: employeeError } = await adminClient
    .from("employees")
    .select("id, name, register_number, position, department, employment_status, employment_type")
    .eq("id", employeeId)
    .maybeSingle();

  if (employeeError) throw new Error(`Gagal memeriksa Employee Master: ${employeeError.message}`);
  if (!employee) {
    return jsonResponse({ success: false, code: "EMPLOYEE_NOT_FOUND", error: "Employee tidak ditemukan. Pastikan data sudah ada di Employee Master." }, 404);
  }

  if (employee.employment_status !== "active") {
    return jsonResponse({
      success: false,
      code: "EMPLOYEE_NOT_ACTIVE",
      error: "Employee belum berstatus Active. Periksa dan perbarui status kepegawaian di Employee Management sebelum membuat akun.",
    }, 409);
  }

  if (!["employee", "contractor"].includes(employee.employment_type)) {
    return jsonResponse({
      success: false,
      code: "EMPLOYEE_TYPE_UNCLASSIFIED",
      error: "Tipe hubungan kerja Employee belum diklasifikasikan. Pilih Employee atau Contractor di Employee Management sebelum membuat akun.",
    }, 409);
  }

  if (isPlaceholderNrp(employee.register_number)) {
    return jsonResponse({ success: false, code: "EMPLOYEE_NRP_MISSING", error: "NRP Employee belum tersedia atau masih berupa placeholder. Lengkapi Employee Master sebelum membuat akun." }, 409);
  }

  const normalizedNrp = normalizeNrp(employee.register_number);

  const { data: profiles, error: profilesError } = await adminClient
    .from("users")
    .select("id, email, name, nrp, role, employee_id");

  if (profilesError) throw new Error(`Gagal memeriksa profil pengguna: ${profilesError.message}`);

  const sameEmployeeProfiles = (profiles || []).filter(
    (profile: UserProfileRow) => profile.employee_id === employee.id
  );
  if (sameEmployeeProfiles.length > 0) {
    const existing = sameEmployeeProfiles[0] as UserProfileRow;
    return jsonResponse({
      success: false,
      code: "EMPLOYEE_ACCOUNT_EXISTS",
      error: `${employee.name} sudah memiliki profil akun MSM (${existing.email}). Gunakan proses pemulihan atau aktivasi akun lama, jangan membuat akun baru.`,
      existing_email: existing.email,
    }, 409);
  }

  const sameNrpProfiles = isPlaceholderNrp(employee.register_number)
    ? []
    : (profiles || []).filter(
        (profile: UserProfileRow) => normalizeNrp(profile.nrp) === normalizedNrp
      );
  if (sameNrpProfiles.length > 0) {
    const existing = sameNrpProfiles[0] as UserProfileRow;
    return jsonResponse({
      success: false,
      code: "NRP_PROFILE_REVIEW_REQUIRED",
      error: `Sudah ada profil MSM dengan NRP ${employee.register_number} (${existing.email}) tetapi belum terhubung secara benar ke Employee Master. Selesaikan mapping/duplikasi profil terlebih dahulu.`,
      existing_email: existing.email,
    }, 409);
  }

  const sameEmailProfile = (profiles || []).find(
    (profile: UserProfileRow) => String(profile.email || "").trim().toLowerCase() === email
  ) as UserProfileRow | undefined;
  if (sameEmailProfile) {
    return jsonResponse({ success: false, code: "PROFILE_EMAIL_EXISTS", error: "Email ini sudah digunakan pada profil MSM. Periksa akun yang sudah ada sebelum melanjutkan." }, 409);
  }

  if (username) {
    const { data: usernameProfile, error: usernameError } = await adminClient
      .from("users")
      .select("id")
      .eq("username", username)
      .maybeSingle();
    if (usernameError) throw new Error(`Gagal memeriksa username: ${usernameError.message}`);
    if (usernameProfile) {
      return jsonResponse({ success: false, code: "USERNAME_EXISTS", error: "Username tersebut sudah digunakan. Pilih username lain atau kosongkan jika tidak diperlukan." }, 409);
    }
  }

  const authUser = await findAuthUserByEmail(adminClient, email);
  if (authUser) {
    return jsonResponse({
      success: false,
      code: "AUTH_ACCOUNT_EXISTS",
      error: authUser.email_confirmed_at
        ? "Email ini sudah terdaftar di Supabase Authentication tetapi belum ditemukan sebagai profil MSM. Jangan membuat akun baru; lakukan pemeriksaan atau pemulihan akun Auth yang sudah ada."
        : "Email ini sudah terdaftar di Supabase Authentication tetapi belum memiliki profil MSM dan belum dikonfirmasi. Selesaikan pemeriksaan akun lama terlebih dahulu.",
      auth_user_confirmed: Boolean(authUser.email_confirmed_at),
      auth_user_last_sign_in_at: authUser.last_sign_in_at || null,
    }, 409);
  }

  const { data: newAuthData, error: createAuthError } = await adminClient.auth.admin.createUser({
    email,
    password,
    // Akun yang dibuat Admin langsung dikonfirmasi, mengikuti mekanisme existing MSM.
    email_confirm: true,
    user_metadata: {
      name: employee.name,
      full_name: employee.name,
      nrp: employee.register_number,
      employee_id: employee.id,
      username: username || null,
      application_role: role,
    },
  });

  if (createAuthError || !newAuthData.user) {
    console.error("AUTH USER CREATION ERROR:", createAuthError?.message);
    const message = createAuthError?.message || "Gagal membuat akun Authentication.";
    return jsonResponse({
      success: false,
      code: "AUTH_CREATE_FAILED",
      error: /already|registered|exists/i.test(message)
        ? "Email sudah terdaftar di Supabase Authentication. Periksa akun lama sebelum mencoba lagi."
        : message,
    }, 409);
  }

  const newUserId = newAuthData.user.id;
  const userPayload = {
    id: newUserId,
    email,
    name: employee.name,
    nrp: employee.register_number,
    employee_id: employee.id,
    username: username || null,
    role,
    // password tidak diisi; autentikasi password ditangani Supabase Auth.
    // is_verified tetap mengikuti default existing karena fungsinya belum diubah pada tahap ini.
  };

  const { error: profileError } = await adminClient.from("users").insert(userPayload);
  if (profileError) {
    console.error("PUBLIC USERS INSERT ERROR:", profileError.message);
    const { error: cleanupAuthError } = await adminClient.auth.admin.deleteUser(newUserId);

    return jsonResponse({
      success: false,
      code: "PROFILE_CREATE_FAILED",
      error: cleanupAuthError
        ? `Profil MSM gagal dibuat (${profileError.message}) dan rollback Auth juga gagal (${cleanupAuthError.message}). Periksa Auth dan public.users secara manual sebelum mencoba ulang.`
        : `Profil MSM gagal dibuat (${profileError.message}). Akun Auth yang baru dibuat sudah dibatalkan melalui rollback.`,
      rollback_auth: cleanupAuthError ? "FAILED" : "SUCCESS",
    }, 500);
  }

  console.log("USER REGISTERED:", {
    id: newUserId,
    employeeId: employee.id,
    role,
    createdBy: callerId,
  });

  return jsonResponse({
    success: true,
    message: "Akun MSM berhasil dibuat dan dihubungkan dengan Employee Master.",
    userId: newUserId,
    employee: {
      id: employee.id,
      name: employee.name,
      register_number: employee.register_number,
    },
    email,
    role,
  }, 201);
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

      const authResult = await requireAdmin(req, supabaseUrl, publishableKey, secretKey);
      if ("response" in authResult) return authResult.response;

      const body = await req.json().catch(() => null);
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return jsonResponse({ success: false, error: "Format request tidak valid." }, 400);
      }

      const action = typeof body.action === "string" ? body.action : "register";

      if (action === "list_employees") {
        const employees = await listEmployees(authResult.adminClient);
        return jsonResponse({ success: true, employees });
      }

      if (action === "register") {
        return await registerUser(authResult.adminClient, authResult.callerId, body as JsonObject);
      }

      return jsonResponse({ success: false, code: "INVALID_ACTION", error: "Action registrasi tidak dikenal." }, 400);
    } catch (error) {
      console.error("REGISTER USER EDGE FUNCTION ERROR:", error);
      return jsonResponse({
        success: false,
        error: error instanceof Error ? error.message : "Terjadi kesalahan internal pada registrasi.",
      }, 500);
    }
  },
};
