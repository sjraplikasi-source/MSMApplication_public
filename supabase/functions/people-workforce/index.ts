import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

type JsonObject = Record<string, unknown>;
type SupabaseClient = ReturnType<typeof createClient>;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-worker-secret, x-retry-count, traceparent, tracestate, baggage',
  'Access-Control-Allow-Methods':
    'GET, POST, PUT, PATCH, DELETE, OPTIONS',
};

const PEOPLE_READ_ROLES = new Set(["admin", "administrator", "superadmin", "supervisor", "superintendent"]);
const EMPLOYEE_SELECT = [
  "id",
  "register_number",
  "name",
  "position",
  "department",
  "employment_type",
  "employment_status",
  "vendor_name",
  "employment_start_date",
  "employment_end_date",
  "created_at",
].join(", ");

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

function normalizeRole(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function parsePositiveInt(value: unknown, fallback: number, maximum: number): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) return fallback;
  return Math.min(parsed, maximum);
}

function cleanSearch(value: unknown): string {
  // Keep PostgREST OR-filter syntax out of user-controlled search text.
  return String(value ?? "")
    .trim()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .slice(0, 80);
}

async function authorize(
  req: Request,
  supabaseUrl: string,
  publishableKey: string,
  secretKey: string,
) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !/^Bearer\s+/i.test(authHeader)) {
    return {
      response: jsonResponse(
        { success: false, code: "SESSION_MISSING", error: "Sesi login tidak ditemukan. Silakan login kembali." },
        401,
      ),
    };
  }

  const accessToken = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!accessToken) {
    return {
      response: jsonResponse(
        { success: false, code: "SESSION_MISSING", error: "Access token kosong." },
        401,
      ),
    };
  }

  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(accessToken);

  if (authError || !authData.user) {
    return {
      response: jsonResponse(
        { success: false, code: "SESSION_INVALID", error: "Sesi login tidak valid atau sudah kedaluwarsa." },
        401,
      ),
    };
  }

  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });

  const { data: profile, error: profileError } = await adminClient
    .from("users")
    .select("id, role, employee_id")
    .eq("id", authData.user.id)
    .maybeSingle();

  if (profileError) {
    console.error("PEOPLE WORKFORCE ROLE CHECK ERROR:", profileError.message);
    return {
      response: jsonResponse(
        { success: false, code: "ROLE_CHECK_FAILED", error: "Gagal memeriksa hak akses People & Capability." },
        500,
      ),
    };
  }

  const role = normalizeRole(profile?.role);
  if (!PEOPLE_READ_ROLES.has(role)) {
    return {
      response: jsonResponse(
        { success: false, code: "FORBIDDEN", error: "Akses People & Capability hanya tersedia untuk Admin, Supervisor, dan Superintendent." },
        403,
      ),
    };
  }

  return { adminClient };
}

async function countEmployees(adminClient: SupabaseClient) {
  const [all, active, pending, employee, contractor] = await Promise.all([
    adminClient.from("employees").select("id", { count: "exact", head: true }),
    adminClient.from("employees").select("id", { count: "exact", head: true }).eq("employment_status", "active"),
    adminClient.from("employees").select("id", { count: "exact", head: true }).eq("employment_status", "pending_review"),
    adminClient.from("employees").select("id", { count: "exact", head: true }).eq("employment_type", "employee"),
    adminClient.from("employees").select("id", { count: "exact", head: true }).eq("employment_type", "contractor"),
  ]);

  const failed = [all, active, pending, employee, contractor].find((result) => result.error);
  if (failed?.error) throw new Error(`Gagal mengambil ringkasan Employee Master: ${failed.error.message}`);

  return {
    total: all.count ?? 0,
    active: active.count ?? 0,
    pendingReview: pending.count ?? 0,
    employees: employee.count ?? 0,
    contractors: contractor.count ?? 0,
  };
}

async function getOverview(adminClient: SupabaseClient) {
  const summary = await countEmployees(adminClient);
  return jsonResponse({ success: true, summary });
}

async function getDirectory(adminClient: SupabaseClient, body: JsonObject) {
  const limit = Math.max(1, parsePositiveInt(body.limit, 25, 100));
  const offset = parsePositiveInt(body.offset, 0, 100000);
  const search = cleanSearch(body.search);
  const status = String(body.status ?? "all");
  const employmentType = String(body.employment_type ?? "all");

  let query = adminClient
    .from("employees")
    .select(EMPLOYEE_SELECT, { count: "exact" })
    .order("name", { ascending: true })
    .range(offset, offset + limit - 1);

  if (["active", "pending_review", "inactive", "resigned", "terminated"].includes(status)) {
    query = query.eq("employment_status", status);
  }
  if (["employee", "contractor", "unclassified"].includes(employmentType)) {
    query = query.eq("employment_type", employmentType);
  }
  if (search) {
    query = query.or(
      `name.ilike.%${search}%,register_number.ilike.%${search}%,position.ilike.%${search}%,department.ilike.%${search}%`,
    );
  }

  const { data, error, count } = await query;
  if (error) throw new Error(`Gagal mengambil Employee Directory: ${error.message}`);

  return jsonResponse({
    success: true,
    employees: data ?? [],
    total: count ?? 0,
    offset,
    limit,
  });
}

async function safeRows(
  label: string,
  request: any,
  warnings: string[],
): Promise<{ rows: any[]; count: number }> {
  const result = await request;
  if (result.error) {
    console.error(`PEOPLE WORKFORCE ${label.toUpperCase()} ERROR:`, result.error.message);
    warnings.push(`Riwayat ${label} belum dapat dimuat.`);
    return { rows: [], count: 0 };
  }
  return { rows: result.data ?? [], count: result.count ?? result.data?.length ?? 0 };
}

async function safeCount(
  label: string,
  request: any,
  warnings: string[],
) {
  const result = await request;
  if (result.error) {
    console.error(`PEOPLE WORKFORCE ${label.toUpperCase()} COUNT ERROR:`, result.error.message);
    warnings.push(`Jumlah ${label} belum dapat dihitung.`);
    return 0;
  }
  return result.count ?? 0;
}

async function getEmployeeProfile(adminClient: SupabaseClient, employeeId: string) {
  if (!isUuid(employeeId)) {
    return jsonResponse({ success: false, code: "INVALID_EMPLOYEE_ID", error: "ID Employee tidak valid." }, 400);
  }

  const { data: employee, error: employeeError } = await adminClient
    .from("employees")
    .select(EMPLOYEE_SELECT)
    .eq("id", employeeId)
    .maybeSingle();

  if (employeeError) throw new Error(`Gagal mengambil Employee Profile: ${employeeError.message}`);
  if (!employee) return jsonResponse({ success: false, code: "EMPLOYEE_NOT_FOUND", error: "Employee tidak ditemukan." }, 404);

  const warnings: string[] = [];
const rmSelect = [
  "report_id,",
  "repair_reports!repair_reports_manpower_report_id_fkey!inner(",
    "id, wo_number, start_date, start_hour, finish_date, finish_hour, area, status,",
    "status_breakdown, activity_status, duration, problem_description, mechanic_comment, part_causing_failure,",
    "equipment:equipment!repair_reports_equipment_id_fkey(code,name,type,maintenance_area),",
    "activity:activities!repair_reports_activity_id_fkey(name),",
    "activity_type:activity_type!repair_reports_activity_type_id_fkey(name),",
    "failure:failure!repair_reports_failure_id_fkey(name),",
    "sub_component:sub_component!repair_reports_sub_component_id_fkey(name)",
    ")",
  ].join("");

  const [rmHistory, rmVerifiedCount, assignments, maintenance, toolLoans, toolDamages, appUsers] = await Promise.all([
    safeRows(
      "R&M Activity",
      adminClient
        .from("repair_reports_manpower")
        .select(rmSelect, { count: "exact" })
        .eq("employee_id", employeeId)
        .order("start_date", { foreignTable: "repair_reports", ascending: false })
        .limit(30),
      warnings,
    ),
    safeCount(
      "R&M Report approved",
      adminClient
        .from("repair_reports_manpower")
        .select("report_id, repair_reports!repair_reports_manpower_report_id_fkey!inner(id)", { count: "exact", head: true })
        .eq("employee_id", employeeId)
        .eq("repair_reports.status", "approved"),
      warnings,
    ),
    safeRows(
      "Backlog assignment",
      adminClient
        .from("backlog_assignments")
        .select("id, assigned_at, backlog:backlogs!backlog_assignments_backlog_id_fkey!inner(id,registration_code,unit_code,problem,date,status,priority)", { count: "exact" })
        .eq("employee_id", employeeId)
        .order("assigned_at", { ascending: false })
        .limit(30),
      warnings,
    ),
    safeRows(
      "Mine Maintenance execution",
      adminClient
        .from("maintenance_executions")
        .select("id, execution_date, hour_meter, actual_work_performed, parts_used, notes, equipment:equipment!maintenance_executions_equipment_id_fkey(code,name,type), component:components!maintenance_executions_component_id_fkey(name,category), service_type:service_types!maintenance_executions_service_type_id_fkey(name,category)", { count: "exact" })
        .eq("technician_id", employeeId)
        .order("execution_date", { ascending: false })
        .limit(30),
      warnings,
    ),
    safeRows(
      "Tool Room loan",
      adminClient
        .from("tool_loans")
        .select("id, quantity, borrowed_at, expected_return_at, returned_at, status, notes, tool:tools!tool_loans_tool_id_fkey(name,category,location)", { count: "exact" })
        .eq("employee_id", employeeId)
        .order("borrowed_at", { ascending: false })
        .limit(30),
      warnings,
    ),
    safeRows(
      "Tool damage report",
      adminClient
        .from("tool_damage_reports")
        .select("id, created_at, damage_category, damage_cause, description, status, tool:tools!tool_damage_reports_tool_id_fkey(name,category)", { count: "exact" })
        .eq("reported_by", employeeId)
        .order("created_at", { ascending: false })
        .limit(30),
      warnings,
    ),
    safeRows(
      "Linked application account",
      adminClient
        .from("users")
        .select("id")
        .eq("employee_id", employeeId),
      warnings,
    ),
  ]);

  const linkedUserIds = appUsers.rows.map((row) => String(row.id));
  if (linkedUserIds.length === 0) {
    warnings.push("Tidak ada akun public.users yang terhubung ke employee_id ini; riwayat backlog yang dicatat melalui akun aplikasi tidak dapat diatribusikan.");
  }
  let createdBacklogs: { rows: any[]; count: number } = { rows: [], count: 0 };
  let closedBacklogs: { rows: any[]; count: number } = { rows: [], count: 0 };

  if (linkedUserIds.length > 0) {
    [createdBacklogs, closedBacklogs] = await Promise.all([
      safeRows(
        "Backlog created",
        adminClient
          .from("backlogs")
          .select("id, registration_code, unit_code, problem, date, status, priority, created_at", { count: "exact" })
          .in("created_by", linkedUserIds)
          .order("created_at", { ascending: false })
          .limit(30),
        warnings,
      ),
      safeRows(
        "Backlog closed",
        adminClient
          .from("backlog_closings")
          .select("id, closed_date, mechanic_name, backlog:backlogs!backlog_closings_backlog_id_fkey!inner(id,registration_code,unit_code,problem,date,status,priority)", { count: "exact" })
          .in("closed_by", linkedUserIds)
          .order("closed_date", { ascending: false })
          .limit(30),
        warnings,
      ),
    ]);
  }

  const rmReports = rmHistory.rows
    .map((row) => row.repair_reports)
    .filter((report) => Boolean(report));

  const summary = {
    rmParticipation: rmHistory.count,
    approvedRmParticipation: rmVerifiedCount,
    backlogAssigned: assignments.count,
    backlogCreated: createdBacklogs.count,
    backlogClosedByLinkedAccount: closedBacklogs.count,
    mineMaintenanceExecutions: maintenance.count,
    toolLoans: toolLoans.count,
    toolDamageReports: toolDamages.count,
  };

  return jsonResponse({
    success: true,
    employee,
    summary,
    history: {
      repairReports: rmReports,
      backlogAssignments: assignments.rows,
      backlogsCreated: createdBacklogs.rows,
      backlogsClosed: closedBacklogs.rows,
      maintenanceExecutions: maintenance.rows,
      toolLoans: toolLoans.rows,
      toolDamageReports: toolDamages.rows,
    },
    dataQuality: {
      warnings,
      excludedSources: [
        {
          source: "inspections",
          reason: "Kolom inspector masih berupa teks dan belum mempunyai employee_id; tidak dimasukkan ke riwayat individu agar tidak salah menghubungkan personel.",
        },
        {
          source: "equipment_temperature_logs",
          reason: "Kolom nama_teknisi masih berupa teks dan belum mempunyai employee_id; tidak dimasukkan ke riwayat individu.",
        },
      ],
      interpretation: [
        "Approved R&M report dihitung sebagai verified participation berdasarkan status approval laporan, bukan sebagai bukti bahwa setiap peserta menjadi pelaksana utama.",
        "Backlog assignment menunjukkan penugasan, bukan bukti bahwa pekerjaan telah dilaksanakan oleh individu.",
        "Maintenance execution menunjukkan technician yang tercatat pada transaksi; schema saat ini belum menyediakan status verifikasi individu.",
        "Tool loan menunjukkan peminjaman dan pengembalian, bukan bukti durasi penggunaan aktual.",
      ],
    },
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

      const auth = await authorize(req, supabaseUrl, publishableKey, secretKey);
      if ("response" in auth) return auth.response;

      const body = await req.json().catch(() => null);
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return jsonResponse({ success: false, code: "INVALID_REQUEST", error: "Format request tidak valid." }, 400);
      }

      const action = typeof body.action === "string" ? body.action : "overview";
      if (action === "overview") return await getOverview(auth.adminClient);
      if (action === "directory") return await getDirectory(auth.adminClient, body as JsonObject);
      if (action === "profile") {
        const employeeId = typeof body.employee_id === "string" ? body.employee_id.trim() : "";
        return await getEmployeeProfile(auth.adminClient, employeeId);
      }

      return jsonResponse({ success: false, code: "INVALID_ACTION", error: "Action People & Capability tidak dikenal." }, 400);
    } catch (error) {
      console.error("PEOPLE WORKFORCE EDGE FUNCTION ERROR:", error);
      return jsonResponse({
        success: false,
        error: "Gagal memproses data People & Capability. Silakan hubungi administrator.",
      }, 500);
    }
  },
};
