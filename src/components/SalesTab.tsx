"use client";

import { useMemo, useState } from "react";
import type { DashboardData } from "@/types/stockpilot";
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
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { ShoppingBag, PackageCheck, ReceiptIndianRupee, RotateCcw, Search } from "lucide-react";

const PIE_COLORS = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#64748b"];

export function SalesTab({ data }: { data: DashboardData }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const k = data.kpis;

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(data.skus.map((s) => s.category))).sort()],
    [data.skus]
  );

  const filteredSkus = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.skus.filter((s) => {
      const catOk = category === "All" || s.category === category;
      const qOk =
        !q ||
        s.sku.toLowerCase().includes(q) ||
        s.product_name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [data.skus, search, category]);

  const bridge = [
    { label: "Gross Sales", amount: k.gross_sales, bar: "bg-indigo-600", pct: 100 },
    { label: "Discounts", amount: -k.discounts, bar: "bg-amber-500", pct: (k.discounts / (k.gross_sales || 1)) * 100 },
    { label: "Cancellations", amount: -k.cancellations, bar: "bg-orange-500", pct: (k.cancellations / (k.gross_sales || 1)) * 100 },
    { label: "Refunds & Returns", amount: -k.refunds, bar: "bg-rose-500", pct: (k.refunds / (k.gross_sales || 1)) * 100 },
    { label: "Net Sales", amount: k.net_sales, bar: "bg-emerald-600", pct: (k.net_sales / (k.gross_sales || 1)) * 100 },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Gross Sales"
          value={formatINRCompact(k.gross_sales)}
          subtitle={`Net Sales ${formatINR(k.net_sales)}`}
          tone="indigo"
          icon={ReceiptIndianRupee}
        />
        <KpiCard
          label="Total Orders"
          value={formatInt(k.total_orders)}
          subtitle={`${formatInt(k.cancelled_orders)} cancelled · ${formatPct(k.cod_share_pct)} COD`}
          tone="default"
          icon={ShoppingBag}
        />
        <KpiCard
          label="Units Ordered"
          value={formatInt(k.units_ordered)}
          subtitle={`AOV ${formatINR(k.aov)} per order`}
          tone="positive"
          icon={PackageCheck}
        />
        <KpiCard
          label="Returns & Refunds"
          value={formatINRCompact(k.refunds)}
          badge={`${formatPct(k.return_rate_pct)} ret`}
          subtitle={`${formatInt(k.units_returned)} units returned · ${formatInt(k.rto_orders)} RTO`}
          tone="warning"
          icon={RotateCcw}
        />
      </div>

      {/* Bridge + Channel Share */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900">Gross-to-Net Sales Bridge</h2>
          <p className="text-xs text-slate-500">Consistent reconciliation used in every export</p>
          <div className="mt-5 space-y-3.5">
            {bridge.map((b) => (
              <div key={b.label}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">{b.label}</span>
                  <span className={`font-semibold tabular-nums ${b.amount < 0 ? "text-rose-600" : "text-slate-900"}`}>
                    {formatINR(b.amount)}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${b.bar}`}
                    style={{ width: `${Math.max(3, Math.min(100, b.pct))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900">Net Sales Share by Channel</h2>
          <p className="text-xs text-slate-500">Omnichannel revenue distribution</p>
          <div className="mt-2 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.channels}
                  dataKey="net_sales"
                  nameKey="channel"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={3}
                >
                  {data.channels.map((ch, idx) => (
                    <Cell key={ch.channel} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val: number) => [formatINR(val), "Net Sales"]} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
            {data.channels.map((ch, idx) => (
              <div key={ch.channel} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 truncate text-slate-600">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                  />
                  {ch.channel}
                </span>
                <span className="font-medium tabular-nums text-slate-900">
                  {formatPct((ch.net_sales / (k.net_sales || 1)) * 100, 0)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900">Daily Order Volume</h2>
          <p className="text-xs text-slate-500">Active non-cancelled orders per day</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.daily_trend} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="date" tickFormatter={formatShortDate} tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} width={30} />
                <Tooltip
                  labelFormatter={(l) => formatShortDate(String(l))}
                  formatter={(v: number) => [formatInt(v), "Orders"]}
                  contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", fontSize: 12 }}
                />
                <Bar dataKey="orders" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* SKU Sales Table */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Product / SKU Sales Performance</h2>
            <p className="text-xs text-slate-500">Kaunse products zyada bike aur kitna revenue aaya</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU or product..."
                className="rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-800 outline-none focus:border-indigo-400 focus:bg-white"
              />
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-indigo-400"
            >
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <th className="py-2.5 pr-3">Product / SKU</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-3 py-2.5 text-right">Orders</th>
                <th className="px-3 py-2.5 text-right">Units</th>
                <th className="px-3 py-2.5 text-right">Returns</th>
                <th className="px-3 py-2.5 text-right">Avg Price</th>
                <th className="px-3 py-2.5 text-right">Gross Sales</th>
                <th className="pl-3 py-2.5 text-right">Net Sales</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSkus.map((s) => (
                <tr key={s.sku} className="hover:bg-slate-50/80">
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-slate-900">{s.product_name}</div>
                    <div className="font-mono text-[10px] text-slate-500">{s.sku}</div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">{s.category}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{formatInt(s.orders)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{formatInt(s.units_ordered)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-amber-700">{formatInt(s.units_returned)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{formatINR(s.avg_selling_price)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{formatINR(s.gross_sales)}</td>
                  <td className="pl-3 py-2.5 text-right font-semibold tabular-nums text-slate-900">{formatINR(s.net_sales)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
