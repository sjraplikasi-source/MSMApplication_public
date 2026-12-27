// src/pages/ToolRoom/pages/Dashboard.tsx
import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  AlertTriangle,
  ArrowLeftRight,
  Clock,
  ClipboardList,
  FileText,
  Package,
  PackageCheck,
  CheckCircle,
  RefreshCw,
  Wrench,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";

type DashboardSummary = {
  total_tool_types: number | string;
  total_stock_units: number | string;
  available_stock_units: number | string;
  borrowed_stock_units: number | string;
  overdue_loan_count: number | string;
  overdue_unit_count: number | string;
  stock_discrepancy_count: number | string;
};

type RecentLoan = {
  id: string;
  quantity: number;
  borrowed_at: string | null;
  expected_return_at: string | null;
  returned_at: string | null;
  created_at: string | null;
  status: "borrowed" | "returned" | string;
  tools: { name: string } | null;
  employees: { name: string; register_number: string | null } | null;
};

const EMPTY_SUMMARY: DashboardSummary = {
  total_tool_types: 0,
  total_stock_units: 0,
  available_stock_units: 0,
  borrowed_stock_units: 0,
  overdue_loan_count: 0,
  overdue_unit_count: 0,
  stock_discrepancy_count: 0,
};

const toNumber = (value: number | string | null | undefined) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const formatNumber = (value: number | string | null | undefined) =>
  new Intl.NumberFormat("id-ID").format(toNumber(value));

const formatDateTime = (value: string | null) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";

  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
};

const isOverdue = (loan: RecentLoan) =>
  loan.status === "borrowed" &&
  !!loan.expected_return_at &&
  new Date(loan.expected_return_at).getTime() < Date.now();

export default function ToolRoomDashboard() {
  const navigate = useNavigate();
  const [summary, setSummary] = useState<DashboardSummary>(EMPTY_SUMMARY);
  const [recentLoans, setRecentLoans] = useState<RecentLoan[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);

    try {
      // RPC performs inventory aggregation in PostgreSQL so dashboard totals
      // are not affected by the PostgREST row limit.
      const [summaryResult, recentResult] = await Promise.all([
        (supabase as any).rpc("get_toolroom_dashboard_summary"),
        supabase
          .from("tool_loans")
          .select(
            "id, quantity, borrowed_at, expected_return_at, returned_at, created_at, status, tools(name), employees(name, register_number)"
          )
          .order("created_at", { ascending: false, nullsFirst: false })
          .limit(8),
      ]);

      if (summaryResult.error) throw summaryResult.error;
      if (recentResult.error) throw recentResult.error;

      const rawSummary = Array.isArray(summaryResult.data)
        ? summaryResult.data[0]
        : summaryResult.data;

      if (!rawSummary) {
        throw new Error("RPC dashboard tidak mengembalikan data ringkasan.");
      }

      setSummary(rawSummary as DashboardSummary);
      setRecentLoans((recentResult.data || []) as unknown as RecentLoan[]);
      setLastUpdated(new Date());
    } catch (error) {
      console.error("TOOL ROOM DASHBOARD ERROR:", error);
      toast.error(
        error instanceof Error
          ? `Gagal memuat dashboard: ${error.message}`
          : "Gagal memuat dashboard Tool Room"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchDashboard();
  }, [fetchDashboard]);

  const overdueCount = toNumber(summary.overdue_loan_count);
  const overdueUnits = toNumber(summary.overdue_unit_count);
  const discrepancyCount = toNumber(summary.stock_discrepancy_count);

  const metricCards = [
    {
      label: "Active Tool Types",
      value: summary.total_tool_types,
      helper: "Jenis tools aktif",
      icon: Wrench,
      iconClass: "text-slate-600 bg-slate-100",
    },
    {
      label: "Total Stock Units",
      value: summary.total_stock_units,
      helper: "Total unit inventaris aktif",
      icon: Package,
      iconClass: "text-blue-700 bg-blue-50",
    },
    {
      label: "Available Units",
      value: summary.available_stock_units,
      helper: "Unit siap dipinjam",
      icon: PackageCheck,
      iconClass: "text-green-700 bg-green-50",
    },
    {
      label: "Borrowed Units",
      value: summary.borrowed_stock_units,
      helper: "Unit dalam peminjaman aktif",
      icon: ClipboardList,
      iconClass: "text-amber-700 bg-amber-50",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header and refresh */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Tool Room Dashboard</h1>
          <p className="mt-1 text-sm text-gray-500">
            Operational overview of tool inventory and borrowing activity.
          </p>
          {lastUpdated && (
            <p className="mt-1 text-xs text-gray-400">
              Last updated: {formatDateTime(lastUpdated.toISOString())}
            </p>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => void fetchDashboard()}
          disabled={loading}
          className="w-full sm:w-auto"
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Inventory quantities: monitoring only, detailed management stays in Tool List */}
      <section aria-label="Inventory overview">
        <div className="mb-3 flex items-center gap-2">
          <Package className="h-5 w-5 text-gray-500" />
          <h2 className="font-semibold text-gray-800">Inventory Overview</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metricCards.map((metric) => {
            const Icon = metric.icon;
            return (
              <Card key={metric.label}>
                <CardContent className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-500">{metric.label}</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">
                      {loading ? "—" : formatNumber(metric.value)}
                    </p>
                    <p className="mt-1 text-xs text-gray-400">{metric.helper}</p>
                  </div>
                  <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${metric.iconClass}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Operational alerts */}
      <section aria-label="Operational alerts" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="flex items-start gap-3 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-700">
              <Clock className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-gray-800">Overdue Returns</h3>
                <span className={`text-xl font-bold tabular-nums ${overdueCount > 0 ? "text-red-700" : "text-gray-900"}`}>
                  {loading ? "—" : formatNumber(overdueCount)}
                </span>
              </div>
              <p className="mt-1 text-sm text-gray-500">
                {loading
                  ? "Memuat data keterlambatan..."
                  : `${formatNumber(overdueUnits)} unit melewati expected return date.`}
              </p>
              <Button
                type="button"
                variant="link"
                className="mt-1 h-auto p-0 text-sm"
                onClick={() => navigate("/toolroom/return-tools")}
              >
                Review borrowed tools
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start gap-3 p-4">
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${discrepancyCount > 0 ? "bg-amber-50 text-amber-700" : "bg-green-50 text-green-700"}`}>
              {discrepancyCount > 0 ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <CheckCircle className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-gray-800">Stock Balance Alerts</h3>
                <span className={`text-xl font-bold tabular-nums ${discrepancyCount > 0 ? "text-amber-700" : "text-green-700"}`}>
                  {loading ? "—" : formatNumber(discrepancyCount)}
                </span>
              </div>
              <p className="mt-1 text-sm text-gray-500">
                {loading
                  ? "Memeriksa kesesuaian stok..."
                  : discrepancyCount > 0
                    ? "Tool dengan saldo stok yang tidak sesuai transaksi peminjaman aktif perlu diaudit."
                    : "Saldo stok sesuai dengan transaksi peminjaman aktif."}
              </p>
              <Button
                type="button"
                variant="link"
                className="mt-1 h-auto p-0 text-sm"
                onClick={() => navigate("/toolroom/list")}
              >
                Open tool inventory
              </Button>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Navigation actions */}
      <section className="flex flex-wrap gap-2" aria-label="Tool room actions">
        <Button type="button" onClick={() => navigate("/toolroom/borrow")}>
          <ArrowLeftRight className="mr-2 h-4 w-4" />
          Borrow Tools
        </Button>
        <Button type="button" variant="outline" onClick={() => navigate("/toolroom/return-tools")}>
          <CheckCircle className="mr-2 h-4 w-4" />
          Return Tools
        </Button>
        <Button type="button" variant="outline" onClick={() => navigate("/toolroom/reports")}>
          <FileText className="mr-2 h-4 w-4" />
          Reports
        </Button>
        <Button type="button" variant="outline" onClick={() => navigate("/toolroom/list")}>
          <Wrench className="mr-2 h-4 w-4" />
          Manage Inventory
        </Button>
      </section>

      {/* Recent loan records */}
      <section>
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-gray-500" />
              <h2 className="font-semibold text-gray-800">Recent Loan Records</h2>
            </div>
            <p className="mt-1 text-sm text-gray-500">
              Eight latest loan records, including their current status.
            </p>
          </div>
          <Button
            type="button"
            variant="link"
            className="h-auto justify-start p-0 sm:justify-end"
            onClick={() => navigate("/toolroom/reports")}
          >
            View all reports
          </Button>
        </div>

        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="min-w-[850px] w-full text-sm">
                <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold">Tool</th>
                    <th className="px-4 py-3 text-left font-semibold">Borrower</th>
                    <th className="px-4 py-3 text-right font-semibold">Qty</th>
                    <th className="px-4 py-3 text-left font-semibold">Borrowed At</th>
                    <th className="px-4 py-3 text-left font-semibold">Expected Return</th>
                    <th className="px-4 py-3 text-left font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading && recentLoans.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                        Loading recent loan records...
                      </td>
                    </tr>
                  )}

                  {!loading && recentLoans.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                        <ClipboardList className="mx-auto mb-2 h-7 w-7 text-gray-300" />
                        No loan records found.
                      </td>
                    </tr>
                  )}

                  {recentLoans.map((loan) => {
                    const overdue = isOverdue(loan);
                    const statusLabel = overdue
                      ? "Overdue"
                      : loan.status === "returned"
                        ? "Returned"
                        : "Borrowed";
                    const statusClass = overdue
                      ? "bg-red-50 text-red-700"
                      : loan.status === "returned"
                        ? "bg-green-50 text-green-700"
                        : "bg-amber-50 text-amber-700";

                    return (
                      <tr key={loan.id} className="hover:bg-gray-50/70">
                        <td className="px-4 py-3 font-medium text-gray-800">
                          {loan.tools?.name || "Tool not found"}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-gray-700">
                            {loan.employees?.name || "Employee not found"}
                          </div>
                          <div className="text-xs text-gray-400">
                            {loan.employees?.register_number || "-"}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {formatNumber(loan.quantity)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                          {formatDateTime(loan.borrowed_at)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                          {formatDateTime(loan.expected_return_at)}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass}`}>
                            {statusLabel}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
