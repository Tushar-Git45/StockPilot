"use client";

import { useState } from "react";
import type { DashboardData, NavTab } from "@/types/stockpilot";
import { Sidebar } from "@/components/Sidebar";
import { OverviewTab } from "@/components/OverviewTab";
import { SalesTab } from "@/components/SalesTab";
import { ProfitTab } from "@/components/ProfitTab";
import { InventoryTab } from "@/components/InventoryTab";
import { ReconciliationTab } from "@/components/ReconciliationTab";
import { InsightsTab } from "@/components/InsightsTab";
import { DataUploadTab } from "@/components/DataUploadTab";
import { formatShortDate } from "@/lib/format";
import { Calendar, Download, Menu } from "lucide-react";

const HEADER_META: Record<NavTab, { title: string; subtitle: string }> = {
  overview: {
    title: "Executive Overview",
    subtitle: "Unified pulse across sales, contribution margin, inventory, reconciliation & AI actions",
  },
  sales: {
    title: "Sales Analytics",
    subtitle: "Orders, units, top-selling SKUs, channel mix & Gross-to-Net revenue bridge",
  },
  profit: {
    title: "Expense & Profit Analytics",
    subtitle: "COGS, shipping, fees, ads, RTO/COD leakage & CM1 → CM2 → CM3 profitability",
  },
  inventory: {
    title: "Inventory Analytics",
    subtitle: "Available stock, velocity, days of cover, slow/dead capital & reorder planner",
  },
  reconciliation: {
    title: "Transaction & Reconciliation",
    subtitle: "Expected vs charged marketplace fees, refunds & actual bank settlement matching",
  },
  insights: {
    title: "Business Intelligence & AI",
    subtitle: "Diagnostic alerts and data-grounded answers for your Indian retail & D2C business",
  },
  data: {
    title: "Data Upload & Pipeline",
    subtitle: "6-step ingestion flow with zero silent data loss & downloadable error reports",
  },
};

export function StockPilotApp({ initialData }: { initialData: DashboardData }) {
  const [data, setData] = useState<DashboardData>(initialData);
  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [mobileOpen, setMobileOpen] = useState(false);

  const meta = HEADER_META[activeTab];
  const criticalCount = data.insights.filter((i) => i.severity === "critical").length;

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar
        active={activeTab}
        onSelect={setActiveTab}
        alertCount={criticalCount}
        rejectedCount={data.pipeline.rejected_rows}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-5 py-3.5 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-slate-900">{meta.title}</h1>
              <p className="hidden text-xs text-slate-500 sm:block">{meta.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 md:flex">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              {formatShortDate(data.meta.period_start)} – {formatShortDate(data.meta.period_end)}
            </span>
            <a
              href="/api/download?file=summary_report"
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </a>
          </div>
        </header>

        {/* Main view */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-5">
          {activeTab === "overview" && <OverviewTab data={data} onNavigate={setActiveTab} />}
          {activeTab === "sales" && <SalesTab data={data} />}
          {activeTab === "profit" && <ProfitTab data={data} />}
          {activeTab === "inventory" && <InventoryTab data={data} />}
          {activeTab === "reconciliation" && <ReconciliationTab data={data} />}
          {activeTab === "insights" && <InsightsTab data={data} />}
          {activeTab === "data" && <DataUploadTab data={data} onDataUpdated={setData} />}
        </main>
      </div>
    </div>
  );
}
