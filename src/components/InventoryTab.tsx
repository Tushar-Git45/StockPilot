"use client";

import { useState } from "react";
import type { DashboardData, InventoryItem } from "@/types/stockpilot";
import { KpiCard } from "@/components/KpiCard";
import { formatINR, formatINRCompact, formatInt } from "@/lib/format";
import { Boxes, AlertTriangle, Clock, PackageX } from "lucide-react";

const STATUS_STYLES: Record<InventoryItem["status"], string> = {
  "Stockout Risk": "bg-rose-100 text-rose-700 border border-rose-200",
  "Low Stock": "bg-amber-100 text-amber-800 border border-amber-200",
  Healthy: "bg-emerald-100 text-emerald-700 border border-emerald-200",
  "Slow Moving": "bg-sky-100 text-sky-700 border border-sky-200",
  "Dead Stock": "bg-slate-200 text-slate-700 border border-slate-300",
};

const FILTERS: ("All" | InventoryItem["status"])[] = [
  "All",
  "Stockout Risk",
  "Low Stock",
  "Healthy",
  "Slow Moving",
  "Dead Stock",
];

export function InventoryTab({ data }: { data: DashboardData }) {
  const [statusFilter, setStatusFilter] = useState<"All" | InventoryItem["status"]>("All");
  const k = data.kpis;
  const counts = k.inventory_counts;

  const filtered = data.inventory.filter((i) =>
    statusFilter === "All" ? true : i.status === statusFilter
  );

  const lockedCapital = data.inventory
    .filter((i) => i.status === "Dead Stock" || i.status === "Slow Moving")
    .reduce((acc, i) => acc + i.inventory_value, 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Inventory Value"
          value={formatINRCompact(k.inventory_value)}
          subtitle={`${formatInt(k.inventory_available_units)} available units`}
          tone="indigo"
          icon={Boxes}
        />
        <KpiCard
          label="Stockout Risk"
          value={formatInt(counts.stockout_risk)}
          subtitle={`${counts.low_stock} low stock ${counts.low_stock === 1 ? "SKU needs" : "SKUs need"} reorder`}
          tone={counts.stockout_risk > 0 ? "negative" : "positive"}
          icon={AlertTriangle}
        />
        <KpiCard
          label="Healthy SKUs"
          value={formatInt(counts.healthy)}
          subtitle={`Out of ${data.inventory.length} tracked SKU locations`}
          tone="positive"
          icon={Clock}
        />
        <KpiCard
          label="Locked Capital (Slow/Dead)"
          value={formatINRCompact(lockedCapital)}
          subtitle={`${counts.slow_moving} slow · ${counts.dead_stock} dead stock`}
          tone="warning"
          icon={PackageX}
        />
      </div>

      {/* Filter Pills + Table */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Stock Snapshot & Reorder Planner</h2>
            <p className="text-xs text-slate-500">Kitna stock available hai, kaunsa slow hai, aur kya khatam hone wala hai</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f}
                onClick={() => setStatusFilter(f)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  statusFilter === f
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
                <th className="py-2.5 pr-3">Product / SKU</th>
                <th className="px-2.5 py-2.5">Warehouse</th>
                <th className="px-2.5 py-2.5 text-right">On Hand</th>
                <th className="px-2.5 py-2.5 text-right">Available</th>
                <th className="px-2.5 py-2.5 text-right">Velocity/day</th>
                <th className="px-2.5 py-2.5 text-right">Days Cover</th>
                <th className="px-2.5 py-2.5 text-right">Value (Cost)</th>
                <th className="px-2.5 py-2.5">Status</th>
                <th className="pl-2.5 py-2.5 text-right">Suggested PO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((item) => (
                <tr key={`${item.sku}-${item.location}`} className="hover:bg-slate-50/80">
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-slate-900">{item.product_name}</div>
                    <div className="font-mono text-[10px] text-slate-500">{item.sku}</div>
                  </td>
                  <td className="px-2.5 py-2.5 text-slate-600">{item.location}</td>
                  <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-600">
                    {formatInt(item.on_hand_qty)}
                    <span className="ml-1 text-[10px] text-slate-400">({item.reserved_qty} res)</span>
                  </td>
                  <td className="px-2.5 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                    {formatInt(item.available_qty)}
                  </td>
                  <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-700">
                    {item.daily_velocity.toFixed(2)}
                  </td>
                  <td className="px-2.5 py-2.5 text-right font-medium tabular-nums text-slate-800">
                    {item.days_of_cover === null ? (
                      <span className="text-slate-400">No sales</span>
                    ) : (
                      `${item.days_of_cover.toFixed(1)}d`
                    )}
                    <div className="text-[10px] font-normal text-slate-400">LT {item.lead_time_days}d</div>
                  </td>
                  <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-700">
                    {formatINR(item.inventory_value)}
                  </td>
                  <td className="px-2.5 py-2.5">
                    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_STYLES[item.status]}`}>
                      {item.status}
                    </span>
                  </td>
                  <td className="pl-2.5 py-2.5 text-right tabular-nums">
                    {item.suggested_reorder_qty > 0 ? (
                      <span className="font-semibold text-indigo-700">+{formatInt(item.suggested_reorder_qty)} units</span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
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
