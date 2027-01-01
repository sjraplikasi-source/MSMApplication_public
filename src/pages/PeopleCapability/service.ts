import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type {
  DirectoryResponse,
  EmployeeProfileResponse,
  PeopleOverviewResponse,
} from "./types";

async function getFunctionError(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    const payload = await error.context.json().catch(() => null);
    return payload?.error || payload?.message || error.message;
  }
  if (error instanceof Error) return error.message;
  return "Terjadi kesalahan saat mengakses People & Capability.";
}

async function invokePeople<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("people-workforce", { body });
  if (error) throw new Error(await getFunctionError(error));
  if (!data?.success) throw new Error(data?.error || "Permintaan People & Capability gagal diproses.");
  return data as T;
}

export function getPeopleOverview(): Promise<PeopleOverviewResponse> {
  return invokePeople<PeopleOverviewResponse>({ action: "overview" });
}

export function getEmployeeDirectory(params: {
  offset?: number;
  limit?: number;
  search?: string;
  status?: string;
  employment_type?: string;
}): Promise<DirectoryResponse> {
  return invokePeople<DirectoryResponse>({ action: "directory", ...params });
}

export function getEmployeeProfile(employeeId: string): Promise<EmployeeProfileResponse> {
  return invokePeople<EmployeeProfileResponse>({ action: "profile", employee_id: employeeId });
}
