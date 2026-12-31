"use client";

import { cn } from "@/lib/format";
import type { LucideIcon } from "lucide-react";

interface KpiCardProps {
  label: string;
  value: string;
  subtitle?: string;
  badge?: string;
  tone?: "default" | "positive" | "negative" | "warning" | "indigo";
  icon?: LucideIcon;
}

const TONE_MAP = {
  default: {
    iconBg: "bg-slate-100 text-slate-600",
    badge: "bg-slate-100 text-slate-700",
    value: "text-slate-900",
  },
  positive: {
    iconBg: "bg-emerald-50 text-emerald-600",
    badge: "bg-emerald-50 text-emerald-700 border border-emerald-200/70",
    value: "text-slate-900",
  },
  negative: {
    iconBg: "bg-rose-50 text-rose-600",
    badge: "bg-rose-50 text-rose-700 border border-rose-200/70",
    value: "text-rose-700",
  },
  warning: {
    iconBg: "bg-amber-50 text-amber-600",
    badge: "bg-amber-50 text-amber-700 border border-amber-200/70",
    value: "text-slate-900",
  },
  indigo: {
    iconBg: "bg-indigo-50 text-indigo-600",
    badge: "bg-indigo-50 text-indigo-700 border border-indigo-200/70",
    value: "text-slate-900",
  },
};

export function KpiCard({
  label,
  value,
  subtitle,
  badge,
  tone = "default",
  icon: Icon,
}: KpiCardProps) {
  const styles = TONE_MAP[tone];
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs transition-shadow hover:shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium tracking-wide text-slate-500 uppercase">
          {label}
        </span>
        {Icon && (
          <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", styles.iconBg)}>
            <Icon className="h-4 w-4" />
          </span>
        )}
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className={cn("text-2xl font-semibold tracking-tight tabular-nums", styles.value)}>
          {value}
        </span>
        {badge && (
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", styles.badge)}>
            {badge}
          </span>
        )}
      </div>
      {subtitle && (
        <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
      )}
    </div>
  );
}
