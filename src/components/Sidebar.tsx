"use client";

import type { NavTab } from "@/types/stockpilot";
import { cn } from "@/lib/format";
import {
  LayoutDashboard,
  TrendingUp,
  IndianRupee,
  Boxes,
  Scale,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";

interface SidebarProps {
  active: NavTab;
  onSelect: (tab: NavTab) => void;
  alertCount: number;
  rejectedCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string; group: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Overview", group: "Workspace", icon: LayoutDashboard },
  { id: "sales", label: "Sales Analytics", group: "5 Core Areas", icon: TrendingUp },
  { id: "profit", label: "Expense & Profit", group: "5 Core Areas", icon: IndianRupee },
  { id: "inventory", label: "Inventory", group: "5 Core Areas", icon: Boxes },
  { id: "reconciliation", label: "Reconciliation", group: "5 Core Areas", icon: Scale },
  { id: "insights", label: "BI & AI Insights", group: "5 Core Areas", icon: Sparkles },
  { id: "data", label: "Data Upload", group: "Pipeline", icon: UploadCloud },
];

export function Sidebar({
  active,
  onSelect,
  alertCount,
  rejectedCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const groups = ["Workspace", "5 Core Areas", "Pipeline"];

  const content = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-200">
      {/* Brand */}
      <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-emerald-500 shadow-sm">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 17L10 11L14 15L20 7" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M16 7H20V11" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-white">StockPilot</div>
            <div className="text-[11px] text-slate-400">Operating Intelligence</div>
          </div>
        </div>
        <button
          onClick={onCloseMobile}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        {groups.map((group) => (
          <div key={group} className="mb-5">
            <div className="mb-1.5 px-3 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">
              {group}
            </div>
            <ul className="space-y-0.5">
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const isActive = active === item.id;
                const badge =
                  item.id === "insights" && alertCount > 0
                    ? { text: String(alertCount), cls: "bg-rose-500/20 text-rose-300 border border-rose-500/30" }
                    : item.id === "data" && rejectedCount > 0
                    ? { text: String(rejectedCount), cls: "bg-amber-500/20 text-amber-300 border border-amber-500/30" }
                    : null;
                return (
                  <li key={item.id}>
                    <button
                      onClick={() => {
                        onSelect(item.id);
                        onCloseMobile();
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                        isActive
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" />
                        {item.label}
                      </span>
                      {badge && (
                        <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums", badge.cls)}>
                          {badge.text}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer pill */}
      <div className="border-t border-slate-800/80 p-4">
        <div className="rounded-lg bg-slate-900/90 p-3 ring-1 ring-slate-800">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span className="text-xs font-medium text-slate-200">MVP Engine v1.0</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
            Python + Pandas pipeline active. Zero silent data loss enforced.
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop rail */}
      <aside className="hidden w-64 shrink-0 lg:sticky lg:top-0 lg:block lg:h-screen">{content}</aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs" onClick={onCloseMobile} />
          <aside className="relative z-10 w-64 max-w-[85vw] shadow-2xl">{content}</aside>
        </div>
      )}
    </>
  );
}
