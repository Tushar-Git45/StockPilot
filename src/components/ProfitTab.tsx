"use client";

import { useState } from "react";
import type { DashboardData } from "@/types/stockpilot";
import { KpiCard } from "@/components/KpiCard";
import { formatINR, formatINRCompact, formatPct } from "@/lib/format";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Legend,
} from "recharts";
import { IndianRupee, Megaphone, Truck, AlertOctagon } from "lucide-react";

export function ProfitTab({ data }: { data: DashboardData }) {
  const [onlyNegative, setOnlyNegative] = useState(false);
  const k = data.kpis;

  const costBreakdown = [
    { name: "Product COGS", value: k.cogs, color: "bg-slate-700" },
    { name: "Ad Spend (CAC)", value: k.ad_spend, color: "bg-rose-500" },
    { name: "Marketplace & Payment Fees", value: k.marketplace_fees, color: "bg-indigo-600" },
    { name: "Forward Shipping", value: k.forward_shipping, color: "bg-sky-500" },
    { name: "Packaging", value: k.packaging_cost, color: "bg-teal-500" },
    { name: "Reverse Shipping", value: k.reverse_shipping, color: "bg-amber-500" },
  ];
  const totalCosts = costBreakdown.reduce((acc, c) => acc + c.value, 0) || 1;

  const skuRows = [...data.skus]
    .filter((s) => (onlyNegative ? s.negative_margin || s.cm3 < 0 : true))
    .sort((a, b) => a.cm2 - b.cm2);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="CM1 (Gross Margin)"
          value={formatINRCompact(k.cm1)}
          badge={formatPct(k.cm1_pct)}
          subtitle={`COGS ${formatINRCompact(k.cogs)}`}
          tone="indigo"
          icon={IndianRupee}
        />
        <KpiCard
          label="CM2 (Post Fees & Ship)"
          value={formatINRCompact(k.cm2)}
          badge={formatPct(k.cm2_pct)}
          subtitle={`${formatINR(k.cm2_per_order)} per order`}
          tone="positive"
          icon={Truck}
        />
        <KpiCard
          label="CM3 (Post Ad Spend)"
          value={formatINRCompact(k.cm3)}
          badge={formatPct(k.cm3_pct)}
          subtitle={`CAC ${formatINR(k.cac)} vs CM2/order ${formatINR(k.cm2_per_order)}`}
          tone={k.cm3 >= 0 ? "positive" : "negative"}
          icon={Megaphone}
        />
        <KpiCard
          label="RTO / COD Loss"
          value={formatINRCompact(k.rto_cod_loss)}
          badge={`${formatPct(k.rto_rate_pct)} RTO`}
          subtitle={`${k.negative_margin_skus} negative-CM2 SKU(s)`}
          tone="warning"
          icon={AlertOctagon}
        />
      </div>

      {/* Cost Mix + Channel Profitability Chart */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs xl:col-span-2">
          <h2 className="text-sm font-semibold text-slate-900">Cost & Expense Breakdown</h2>
          <p className="text-xs text-slate-500">Total variable & marketing spend: {formatINR(totalCosts)}</p>
          <div className="mt-4 space-y-3">
            {costBreakdown.map((item) => {
              const share = (item.value / totalCosts) * 100;
              return (
                <div key={item.name}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{item.name}</span>
                    <span className="tabular-nums text-slate-900">
                      <span className="font-semibold">{formatINR(item.value)}</span>
                      <span className="ml-1.5 text-slate-400">({formatPct(share, 0)})</span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full rounded-full ${item.color}`} style={{ width: `${share}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-5 rounded-lg border border-amber-200/70 bg-amber-50/70 p-3 text-xs leading-relaxed text-amber-900">
            <strong>CAC vs Unit Economics:</strong> New-customer CAC is{" "}
            <span className="font-semibold">{formatINR(k.cac)}</span>, while{" "}
            <strong>blended ad spend per order</strong> is{" "}
            <span className="font-semibold">
              {formatINR(k.total_orders ? k.ad_spend / k.total_orders : 0)}
            </span>{" "}
            vs average CM2/order of{" "}
            <span className="font-semibold">{formatINR(k.cm2_per_order)}</span>.{" "}
            {k.cm3 < 0
              ? "Total ad spend currently exceeds CM2 — trim low-ROAS campaigns to turn CM3 positive."
              : "Contribution margin stays positive after total ad spend."}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs xl:col-span-3">
          <h2 className="text-sm font-semibold text-slate-900">Channel CM1 vs CM2 vs CM3</h2>
          <p className="text-xs text-slate-500">Spot which channel earns money and which loses it after ads</p>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.channels} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="channel" tick={{ fontSize: 12, fill: "#334155" }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} width={58} />
                <Tooltip
                  formatter={(val: number, name: string) => [formatINR(val), name]}
                  contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <ReferenceLine y={0} stroke="#64748b" />
                <Bar dataKey="cm1" name="CM1" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                <Bar dataKey="cm2" name="CM2" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="cm3" name="CM3" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Returns & RTO Reasons */}
      {data.returns_by_reason.length > 0 && (
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900">Return & RTO Reason Breakdown</h2>
          <p className="text-xs text-slate-500">Top operational drivers behind refunds and reverse shipping leakage</p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.returns_by_reason.slice(0, 6).map((r) => (
              <div
                key={`${r.return_type}-${r.reason}`}
                className="flex items-start justify-between rounded-lg border border-slate-200/70 bg-slate-50/70 p-3"
              >
                <div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      r.return_type === "RTO"
                        ? "bg-rose-100 text-rose-700"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {r.return_type}
                  </span>
                  <div className="mt-1.5 text-xs font-medium text-slate-900">{r.reason}</div>
                  <div className="text-[11px] text-slate-500">{r.count} cases · {r.units} units</div>
                </div>
                <div className="text-right text-xs tabular-nums">
                  <div className="font-semibold text-slate-800">{formatINR(r.refund_amount)}</div>
                  <div className="text-[10px] text-slate-500">Rev. ship {formatINR(r.reverse_shipping)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SKU Profitability Matrix */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">SKU Profitability Matrix (CM1 → CM2 → CM3)</h2>
            <p className="text-xs text-slate-500">Sorted lowest-to-highest CM2 so leakage SKUs surface first</p>
          </div>
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={onlyNegative}
              onChange={(e) => setOnlyNegative(e.target.checked)}
              className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            />
            Show negative-margin SKUs only
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <th className="py-2.5 pr-3">Product / SKU</th>
                <th className="px-2.5 py-2.5 text-right">Net Sales</th>
                <th className="px-2.5 py-2.5 text-right">COGS</th>
                <th className="px-2.5 py-2.5 text-right">CM1</th>
                <th className="px-2.5 py-2.5 text-right">Fees</th>
                <th className="px-2.5 py-2.5 text-right">Ship + Pkg</th>
                <th className="px-2.5 py-2.5 text-right">CM2</th>
                <th className="px-2.5 py-2.5 text-right">Ad Alloc.</th>
                <th className="pl-2.5 py-2.5 text-right">CM3</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {skuRows.map((s) => (
                <tr
                  key={s.sku}
                  className={s.negative_margin ? "bg-rose-50/60 hover:bg-rose-50" : "hover:bg-slate-50/80"}
                >
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-900">{s.product_name}</span>
                      {s.negative_margin && (
                        <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                          Loss
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">{s.sku}</div>
                  </td>
                  <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-900">{formatINR(s.net_sales)}</td>
                  <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-600">{formatINR(s.cogs)}</td>
                  <td className="px-2.5 py-2.5 text-right tabular-nums text-sky-700">{formatINR(s.cm1)}</td>
                  <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-600">{formatINR(s.fees)}</td>
                  <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-600">{formatINR(s.shipping + s.packaging)}</td>
                  <td className={`px-2.5 py-2.5 text-right font-semibold tabular-nums ${s.cm2 < 0 ? "text-rose-700" : "text-emerald-700"}`}>
                    {formatINR(s.cm2)}
                    <div className="text-[10px] font-normal">{formatPct(s.cm2_pct)}</div>
                  </td>
                  <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-600">{formatINR(s.ad_spend_alloc)}</td>
                  <td className={`pl-2.5 py-2.5 text-right font-semibold tabular-nums ${s.cm3 < 0 ? "text-rose-700" : "text-emerald-700"}`}>
                    {formatINR(s.cm3)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
