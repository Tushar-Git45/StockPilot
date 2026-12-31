"use client";

import { useState } from "react";
import type { DashboardData, InsightCard } from "@/types/stockpilot";
import { answerBusinessQuestion, type AiAnswer } from "@/lib/ai-query";
import { formatINRCompact } from "@/lib/format";
import { Sparkles, Send, AlertOctagon, AlertTriangle, Info, ArrowUpRight } from "lucide-react";

const SUGGESTED_PROMPTS = [
  "Why is CM3 negative right now?",
  "Fee overcharge aur reconciliation status kya hai?",
  "Kaunse products out of stock hone wale hain?",
  "How much RTO / COD loss did we take?",
  "Top selling products aur best channel?",
];

export function InsightsTab({ data }: { data: DashboardData }) {
  const [severityFilter, setSeverityFilter] = useState<"all" | InsightCard["severity"]>("all");
  const [query, setQuery] = useState("");
  const [qaHistory, setQaHistory] = useState<{ q: string; a: AiAnswer }[]>([
    {
      q: "Why is CM3 negative right now?",
      a: answerBusinessQuestion("Why is CM3 negative right now?", data),
    },
  ]);

  const ask = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    const ans = answerBusinessQuestion(trimmed, data);
    setQaHistory((prev) => [{ q: trimmed, a: ans }, ...prev].slice(0, 5));
    setQuery("");
  };

  const filtered = data.insights.filter((i) =>
    severityFilter === "all" ? true : i.severity === severityFilter
  );

  const totalImpact = data.insights.reduce((acc, i) => acc + i.impact_inr, 0);

  return (
    <div className="space-y-6">
      {/* Ask StockPilot BI Console */}
      <div className="overflow-hidden rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 p-5 text-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/20 ring-1 ring-indigo-400/30">
              <Sparkles className="h-4 w-4 text-indigo-300" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-white">Ask StockPilot AI</h2>
              <p className="text-xs text-slate-300">
                Grounded answers from your active dataset — English ya Hinglish mein poocho
              </p>
            </div>
          </div>
          <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-400/25">
            {formatINRCompact(totalImpact)} total opportunity detected
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(query);
          }}
          className="mt-4 flex gap-2"
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. Which SKU is losing money? or Mera profit kam kyun hua?"
            className="flex-1 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-sm text-white placeholder-slate-400 outline-none focus:border-indigo-400 focus:bg-white/15"
          />
          <button
            type="submit"
            className="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-400"
          >
            <Send className="h-4 w-4" /> Ask
          </button>
        </form>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              onClick={() => ask(prompt)}
              className="rounded-full bg-white/10 px-3 py-1 text-[11px] text-slate-200 transition hover:bg-white/20"
            >
              {prompt}
            </button>
          ))}
        </div>

        {qaHistory.length > 0 && (
          <div className="mt-4 space-y-3">
            {qaHistory.slice(0, 2).map((item, idx) => (
              <div key={`${item.q}-${idx}`} className="rounded-xl border border-white/10 bg-white/5 p-4">
                <div className="text-[11px] font-medium text-indigo-300">Q: {item.q}</div>
                <div className="mt-1 text-sm font-semibold text-white">{item.a.headline}</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{item.a.body}</p>
                {item.a.bullets.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs text-slate-200">
                    {item.a.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-2.5 flex items-start gap-1.5 rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200 ring-1 ring-emerald-400/20">
                  <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span><strong>Recommended Action:</strong> {item.a.action}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Diagnostic Cards */}
      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Prioritized Business Intelligence & Exception Alerts ({filtered.length})
            </h2>
            <p className="text-xs text-slate-500">Kya ho raha hai · Kyun ho raha hai · Kya action lena chahiye</p>
          </div>
          <div className="flex gap-1.5">
            {(["all", "critical", "warning", "info"] as const).map((sev) => (
              <button
                key={sev}
                onClick={() => setSeverityFilter(sev)}
                className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${
                  severityFilter === sev
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filtered.map((ins) => {
            const sevCfg =
              ins.severity === "critical"
                ? { icon: AlertOctagon, pill: "bg-rose-100 text-rose-700", border: "border-l-rose-500" }
                : ins.severity === "warning"
                ? { icon: AlertTriangle, pill: "bg-amber-100 text-amber-800", border: "border-l-amber-500" }
                : { icon: Info, pill: "bg-sky-100 text-sky-700", border: "border-l-sky-500" };
            const SevIcon = sevCfg.icon;
            return (
              <div
                key={ins.id}
                className={`rounded-xl border border-slate-200/80 border-l-4 ${sevCfg.border} bg-white p-4 shadow-xs`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${sevCfg.pill}`}>
                      <SevIcon className="h-3 w-3" /> {ins.severity}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase text-slate-600">
                      {ins.category}
                    </span>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-400 uppercase">Est. Impact</div>
                    <div className="text-xs font-bold tabular-nums text-slate-900">{formatINRCompact(ins.impact_inr)}</div>
                  </div>
                </div>
                <h3 className="mt-2.5 text-sm font-semibold text-slate-900">{ins.title}</h3>
                <div className="mt-2.5 space-y-2 text-xs">
                  <div>
                    <span className="font-semibold text-slate-700">What happened: </span>
                    <span className="text-slate-600">{ins.what_happened}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Why: </span>
                    <span className="text-slate-600">{ins.why}</span>
                  </div>
                  <div className="rounded-lg bg-emerald-50/80 px-3 py-2 text-emerald-900 ring-1 ring-emerald-200/60">
                    <span className="font-semibold">Action: </span>
                    {ins.action}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
