"use client";

import type { DashboardData, NavTab } from "@/types/stockpilot";
import { KpiCard } from "@/components/KpiCard";
import { formatINR, formatINRCompact, formatInt, formatPct, formatShortDate } from "@/lib/format";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import {
  IndianRupee,
  ShoppingBag,
  AlertTriangle,
  Scale,
  Boxes,
  ArrowRight,
  Sparkles,
  TrendingDown,
} from "lucide-react";

interface OverviewTabProps {
  data: DashboardData;
  onNavigate: (tab: NavTab) => void;
}

export function OverviewTab({ data, onNavigate }: OverviewTabProps) {
  const k = data.kpis;
  const rs = data.reconciliation.summary;

  const waterfallData = [
    { name: "Net Sales", value: k.net_sales, color: "#4f46e5" },
    { name: "CM1", value: k.cm1, color: "#0ea5e9" },
    { name: "CM2", value: k.cm2, color: "#10b981" },
    { name: "CM3", value: k.cm3, color: k.cm3 >= 0 ? "#059669" : "#e11d48" },
  ];

  const topInsights = data.insights.slice(0, 4);

  return (
    <div className="space-y-6">
      {/* Top KPI Grid — all 5 areas at a glance */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Net Sales"
          value={formatINRCompact(k.net_sales)}
          subtitle={`${formatInt(k.total_orders)} orders · AOV ${formatINR(k.aov)}`}
          tone="indigo"
          icon={ShoppingBag}
        />
        <KpiCard
          label="CM2 Contribution"
          value={formatINRCompact(k.cm2)}
          badge={formatPct(k.cm2_pct)}
          subtitle={`CM1 ${formatINRCompact(k.cm1)} after COGS`}
          tone="positive"
          icon={IndianRupee}
        />
        <KpiCard
          label="CM3 (After Ads)"
          value={formatINRCompact(k.cm3)}
          badge={formatPct(k.cm3_pct)}
          subtitle={`Ad spend ${formatINRCompact(k.ad_spend)} · ROAS ${k.roas.toFixed(2)}x`}
          tone={k.cm3 >= 0 ? "positive" : "negative"}
          icon={TrendingDown}
        />
        <KpiCard
          label="RTO & Fee Leakage"
          value={formatINRCompact(k.rto_cod_loss + k.fee_overcharge_total)}
          subtitle={`RTO ${formatINRCompact(k.rto_cod_loss)} · Fees ${formatINRCompact(k.fee_overcharge_total)}`}
          tone="warning"
          icon={AlertTriangle}
        />
        <KpiCard
          label="Bank Match Rate"
          value={formatPct(rs.match_rate_pct)}
          subtitle={`Settled ${formatINRCompact(rs.total_bank_settled)} · ${k.inventory_counts.stockout_risk} stockout risks`}
          tone={rs.match_rate_pct >= 92 ? "positive" : "warning"}
          icon={Scale}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        {/* Daily Revenue vs CM2 */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Daily Net Sales, CM2 & CM3 Trend
              </h2>
              <p className="text-xs text-slate-500">
                {formatShortDate(data.meta.period_start)} – {formatShortDate(data.meta.period_end)} ({data.meta.window_days} days)
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" /> Net Sales
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> CM2
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> CM3
              </span>
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.daily_trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="nsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="cm2Grad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="date" tickFormatter={formatShortDate} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} width={58} />
                <Tooltip
                  formatter={(val: number, name: string) => [formatINR(val), name]}
                  labelFormatter={(label) => formatShortDate(String(label))}
                  contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", fontSize: 12 }}
                />
                <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="3 3" />
                <Area type="monotone" dataKey="net_sales" name="Net Sales" stroke="#4f46e5" strokeWidth={2} fill="url(#nsGrad)" />
                <Area type="monotone" dataKey="cm2" name="CM2" stroke="#10b981" strokeWidth={2} fill="url(#cm2Grad)" />
                <Area type="monotone" dataKey="cm3" name="CM3" stroke="#e11d48" strokeWidth={1.8} fill="none" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Margin Bridge */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Contribution Margin Ladder</h2>
              <p className="text-xs text-slate-500">From Net Sales down to CM3</p>
            </div>
            <button
              onClick={() => onNavigate("profit")}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Details →
            </button>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={waterfallData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#334155" }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} width={58} />
                <Tooltip
                  formatter={(val: number) => [formatINR(val), "Amount"]}
                  contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", fontSize: 12 }}
                />
                <ReferenceLine y={0} stroke="#64748b" />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={54}>
                  {waterfallData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Channel Table + Priority AI Alerts */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
        {/* Channel Summary */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs xl:col-span-3">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Channel Performance Matrix</h2>
              <p className="text-xs text-slate-500">Revenue, CM2/CM3, RTO rate, and fee variance by channel</p>
            </div>
            <button
              onClick={() => onNavigate("sales")}
              className="flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Sales Analytics <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                  <th className="py-2.5 pr-3">Channel</th>
                  <th className="px-3 py-2.5 text-right">Orders</th>
                  <th className="px-3 py-2.5 text-right">Net Sales</th>
                  <th className="px-3 py-2.5 text-right">CM2</th>
                  <th className="px-3 py-2.5 text-right">CM3</th>
                  <th className="px-3 py-2.5 text-right">RTO %</th>
                  <th className="pl-3 py-2.5 text-right">Fee Var.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.channels.map((ch) => (
                  <tr key={ch.channel} className="hover:bg-slate-50/80">
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{ch.channel}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{formatInt(ch.orders)}</td>
                    <td className="px-3 py-2.5 text-right font-medium tabular-nums text-slate-900">{formatINR(ch.net_sales)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">{formatINR(ch.cm2)}</td>
                    <td className={`px-3 py-2.5 text-right font-medium tabular-nums ${ch.cm3 >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                      {formatINR(ch.cm3)}
                    </td>
                    <td className={`px-3 py-2.5 text-right tabular-nums ${ch.rto_rate_pct >= 15 ? "font-medium text-amber-700" : "text-slate-600"}`}>
                      {formatPct(ch.rto_rate_pct)}
                    </td>
                    <td className={`pl-3 py-2.5 text-right tabular-nums ${ch.fee_variance > 0 ? "font-medium text-rose-600" : "text-slate-500"}`}>
                      {ch.fee_variance > 0 ? `+${formatINR(ch.fee_variance)}` : formatINR(ch.fee_variance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Inventory mini strip */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-slate-700">
              <Boxes className="h-4 w-4 text-indigo-600" />
              <span className="font-medium">Inventory Snapshot:</span>
              <span>{formatINRCompact(k.inventory_value)} at cost</span>
              <span className="text-slate-400">·</span>
              <span className="text-rose-600 font-medium">{k.inventory_counts.stockout_risk} stockout risk</span>
              <span className="text-slate-400">·</span>
              <span className="text-amber-600 font-medium">{k.inventory_counts.dead_stock + k.inventory_counts.slow_moving} slow/dead</span>
            </div>
            <button onClick={() => onNavigate("inventory")} className="font-medium text-indigo-600 hover:underline">
              Open Inventory →
            </button>
          </div>
        </div>

        {/* Priority AI Alerts */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs xl:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-semibold text-slate-900">Priority BI Actions</h2>
            </div>
            <button
              onClick={() => onNavigate("insights")}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              All ({data.insights.length}) →
            </button>
          </div>
          <div className="space-y-3">
            {topInsights.map((ins) => (
              <div
                key={ins.id}
                className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3 transition-colors hover:border-indigo-200 hover:bg-indigo-50/30"
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      ins.severity === "critical"
                        ? "bg-rose-100 text-rose-700"
                        : ins.severity === "warning"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-sky-100 text-sky-700"
                    }`}
                  >
                    {ins.severity}
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-slate-700">
                    Impact {formatINRCompact(ins.impact_inr)}
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-semibold text-slate-900">{ins.title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{ins.action}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
