"use client";

import { useState } from "react";
import type { DashboardData, DiscrepancyRow } from "@/types/stockpilot";
import { KpiCard } from "@/components/KpiCard";
import { formatINR, formatINRCompact, formatInt, formatPct, formatShortDate } from "@/lib/format";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Scale, Landmark, AlertCircle, Clock, Download } from "lucide-react";

const STATUS_BADGE: Record<DiscrepancyRow["status"], string> = {
  "Fee Overcharge": "bg-rose-100 text-rose-700",
  "Under-settled": "bg-amber-100 text-amber-800",
  "Pending Settlement": "bg-sky-100 text-sky-700",
  "Over-settled": "bg-emerald-100 text-emerald-700",
};

export function ReconciliationTab({ data }: { data: DashboardData }) {
  const [filter, setFilter] = useState<"All" | DiscrepancyRow["status"]>("All");
  const [showAll, setShowAll] = useState(false);
  const rs = data.reconciliation.summary;

  const filtered = data.reconciliation.discrepancies.filter((d) =>
    filter === "All" ? true : d.status === filter
  );
  const visible = showAll ? filtered : filtered.slice(0, 60);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Bank Settled Total"
          value={formatINRCompact(rs.total_bank_settled)}
          subtitle={`${formatInt(rs.settled_orders_count)} orders settled`}
          tone="indigo"
          icon={Landmark}
        />
        <KpiCard
          label="Match Rate"
          value={formatPct(rs.match_rate_pct)}
          subtitle={`${formatInt(rs.matched_orders_count)} matched within tolerance`}
          tone={rs.match_rate_pct >= 92 ? "positive" : "warning"}
          icon={Scale}
        />
        <KpiCard
          label="Fee Overcharges"
          value={formatINR(rs.fee_overcharge_total)}
          badge={`${rs.fee_overcharge_count} orders`}
          subtitle={`Charged ${formatINRCompact(rs.charged_fee_settled)} vs exp ${formatINRCompact(rs.expected_fee_settled)}`}
          tone={rs.fee_overcharge_total > 0 ? "negative" : "positive"}
          icon={AlertCircle}
        />
        <KpiCard
          label="Pending Settlements"
          value={formatINRCompact(rs.pending_amount_estimate)}
          badge={`${rs.pending_orders_count} orders`}
          subtitle={`TCS/TDS ${formatINRCompact(rs.total_tcs_tds)} · Refunds ${formatINRCompact(rs.total_refund_deducted)}`}
          tone="warning"
          icon={Clock}
        />
      </div>

      {/* Fee Variance Chart */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Marketplace Fee Variance by Channel</h2>
            <p className="text-xs text-slate-500">
              Charged fee minus expected rate-card fee (positive = overcharged & claimable)
            </p>
          </div>
          <a
            href="/api/download?file=discrepancies"
            className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" /> Export Discrepancy CSV
          </a>
        </div>
        <div className="h-60">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.channels} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="channel" tick={{ fontSize: 12, fill: "#334155" }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} width={56} />
              <Tooltip
                formatter={(val: number) => [formatINR(val, true), "Fee Variance"]}
                contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", fontSize: 12 }}
              />
              <Bar dataKey="fee_variance" fill="#e11d48" radius={[6, 6, 0, 0]} maxBarSize={56} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Order-Level Discrepancies */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Order-Level Settlement Exceptions</h2>
            <p className="text-xs text-slate-500">
              Showing {visible.length} of {filtered.length} mismatched or pending orders
              {data.reconciliation.discrepancies.length !== filtered.length
                ? ` (${data.reconciliation.discrepancies.length} total)`
                : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(["All", "Fee Overcharge", "Under-settled", "Pending Settlement"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  filter === f
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <th className="py-2.5 pr-3">Order ID</th>
                <th className="px-2.5 py-2.5">Channel</th>
                <th className="px-2.5 py-2.5">Order Date</th>
                <th className="px-2.5 py-2.5 text-right">Exp. Fee</th>
                <th className="px-2.5 py-2.5 text-right">Charged</th>
                <th className="px-2.5 py-2.5 text-right">Fee Var.</th>
                <th className="px-2.5 py-2.5 text-right">Settled</th>
                <th className="px-2.5 py-2.5">UTR</th>
                <th className="pl-2.5 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((d) => (
                <tr key={d.order_id} className="hover:bg-slate-50/80">
                  <td className="py-2.5 pr-3">
                    <div className="font-mono font-medium text-slate-900">{d.order_id}</div>
                    <div className="text-[10px] text-slate-500">{d.sku} · {d.payment_mode}</div>
                  </td>
                  <td className="px-2.5 py-2.5 text-slate-700">{d.channel}</td>
                  <td className="px-2.5 py-2.5 text-slate-600">{formatShortDate(d.order_date)}</td>
                  <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-600">{formatINR(d.expected_fee, true)}</td>
                  <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-800">{formatINR(d.charged_fee, true)}</td>
                  <td className={`px-2.5 py-2.5 text-right font-semibold tabular-nums ${d.fee_variance > 5 ? "text-rose-600" : "text-slate-500"}`}>
                    {d.fee_variance > 0 ? `+${formatINR(d.fee_variance, true)}` : formatINR(d.fee_variance, true)}
                  </td>
                  <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-900">{formatINR(d.net_settled, true)}</td>
                  <td className="px-2.5 py-2.5 font-mono text-[10px] text-slate-500">{d.bank_utr || "—"}</td>
                  <td className="pl-2.5 py-2.5">
                    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_BADGE[d.status]}`}>
                      {d.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length > 60 && (
          <div className="mt-3 flex justify-center">
            <button
              onClick={() => setShowAll((prev) => !prev)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              {showAll ? "Show first 60 rows" : `Show all ${filtered.length} rows`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
