export type EmploymentType = "employee" | "contractor" | "unclassified" | string;
export type EmploymentStatus = "active" | "pending_review" | "inactive" | "resigned" | "terminated" | string;

export interface EmployeeSummary {
  total: number;
  active: number;
  pendingReview: number;
  employees: number;
  contractors: number;
}

export interface EmployeeRecord {
  id: string;
  register_number: string | null;
  name: string;
  position: string | null;
  department: string | null;
  employment_type: EmploymentType | null;
  employment_status: EmploymentStatus | null;
  vendor_name: string | null;
  employment_start_date: string | null;
  employment_end_date: string | null;
  created_at: string | null;
}

export interface DirectoryResponse {
  success: true;
  employees: EmployeeRecord[];
  total: number;
  offset: number;
  limit: number;
}

export interface PeopleOverviewResponse {
  success: true;
  summary: EmployeeSummary;
}

export interface RepairReportHistory {
  id: string;
  wo_number: string | null;
  start_date: string;
  start_hour: string;
  finish_date: string;
  finish_hour: string;
  area: string | null;
  status: string;
  status_breakdown: string | null;
  activity_status: string | null;
  duration: number | string | null;
  problem_description: string | null;
  mechanic_comment: string | null;
  part_causing_failure: string | null;
  equipment: { code?: string; name?: string | null; type?: string | null; maintenance_area?: string | null } | null;
  activity: { name?: string } | null;
  activity_type: { name?: string } | null;
  failure: { name?: string } | null;
  sub_component: { name?: string } | null;
}

export interface BacklogHistory {
  id: string;
  registration_code?: string | null;
  unit_code?: string | null;
  problem?: string | null;
  date?: string | null;
  status?: string | null;
  priority?: string | null;
  created_at?: string | null;
}

export interface BacklogAssignmentHistory {
  id: string;
  assigned_at: string | null;
  backlog: BacklogHistory | null;
}

export interface BacklogClosingHistory {
  id: string;
  closed_date: string | null;
  mechanic_name: string | null;
  backlog: BacklogHistory | null;
}

export interface MaintenanceExecutionHistory {
  id: string;
  execution_date: string;
  hour_meter: number | null;
  actual_work_performed: string;
  parts_used: string | null;
  notes: string | null;
  equipment: { code?: string; name?: string | null; type?: string | null } | null;
  component: { name?: string; category?: string | null } | null;
  service_type: { name?: string; category?: string | null } | null;
}

export interface ToolLoanHistory {
  id: string;
  quantity: number;
  borrowed_at: string | null;
  expected_return_at: string;
  returned_at: string | null;
  status: string | null;
  notes: string | null;
  tool: { name?: string; category?: string; location?: string } | null;
}

export interface ToolDamageHistory {
  id: number;
  created_at: string | null;
  damage_category: string | null;
  damage_cause: string | null;
  description: string | null;
  status: string | null;
  tool: { name?: string; category?: string } | null;
}

export interface EmployeeProfileSummary {
  rmParticipation: number;
  approvedRmParticipation: number;
  backlogAssigned: number;
  backlogCreated: number;
  backlogClosedByLinkedAccount: number;
  mineMaintenanceExecutions: number;
  toolLoans: number;
  toolDamageReports: number;
}

export interface EmployeeProfileResponse {
  success: true;
  employee: EmployeeRecord;
  summary: EmployeeProfileSummary;
  history: {
    repairReports: RepairReportHistory[];
    backlogAssignments: BacklogAssignmentHistory[];
    backlogsCreated: BacklogHistory[];
    backlogsClosed: BacklogClosingHistory[];
    maintenanceExecutions: MaintenanceExecutionHistory[];
    toolLoans: ToolLoanHistory[];
    toolDamageReports: ToolDamageHistory[];
  };
  dataQuality: {
    warnings: string[];
    excludedSources: { source: string; reason: string }[];
    interpretation: string[];
  };
}
