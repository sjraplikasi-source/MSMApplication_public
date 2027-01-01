-- People & Capability Phase 1
-- Purpose: support employee-scoped history lookups without changing existing data.
-- Safe to re-run: all indexes use IF NOT EXISTS.
-- No transaction rows, employee identifiers, or existing relationships are modified.

CREATE INDEX IF NOT EXISTS idx_maintenance_executions_technician_date
  ON public.maintenance_executions (technician_id, execution_date DESC)
  WHERE technician_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tool_loans_employee_borrowed
  ON public.tool_loans (employee_id, borrowed_at DESC)
  WHERE employee_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tool_damage_reports_reporter_created
  ON public.tool_damage_reports (reported_by, created_at DESC)
  WHERE reported_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_backlogs_creator_created
  ON public.backlogs (created_by, created_at DESC)
  WHERE created_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_backlog_closings_closed_by_date
  ON public.backlog_closings (closed_by, closed_date DESC)
  WHERE closed_by IS NOT NULL;
