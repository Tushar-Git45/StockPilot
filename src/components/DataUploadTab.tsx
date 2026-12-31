"use client";

import { useState } from "react";
import type { DashboardData } from "@/types/stockpilot";
import { formatInt } from "@/lib/format";
import {
  CheckCircle2,
  Download,
  UploadCloud,
  RefreshCw,
  AlertTriangle,
  FileSpreadsheet,
  ArrowRight,
} from "lucide-react";

interface DataUploadTabProps {
  data: DashboardData;
  onDataUpdated: (fresh: DashboardData) => void;
}

const TEMPLATES = [
  { key: "sku_costs", label: "SKU Costs", desc: "sku, product_name, category, unit_cogs, packaging_cost, mrp" },
  { key: "orders", label: "Orders", desc: "order_id, order_date, channel, sku, qty, gross, discount, status, payment_mode..." },
  { key: "returns", label: "Returns & RTO", desc: "return_id, order_id, return_date, refund_amount, return_type, reverse_shipping..." },
  { key: "settlements", label: "Settlements", desc: "settlement_id, order_id, charged_fee, tax_tcs_tds, net_settled, bank_utr..." },
  { key: "ad_spend", label: "Ad Spend", desc: "date, channel, campaign_id, ad_spend, attributed_revenue, new_customers" },
  { key: "inventory", label: "Inventory Snapshot", desc: "snapshot_date, sku, location, on_hand_qty, reserved_qty, reorder_level, lead_time" },
] as const;

const PIPELINE_STEPS = [
  { step: 1, title: "Business Data", desc: "Amazon, Flipkart, Myntra, Shopify, Excel" },
  { step: 2, title: "Collection", desc: "6 standard CSV uploads (API later)" },
  { step: 3, title: "Cleaning", desc: "Duplicates, missing & invalid rows" },
  { step: 4, title: "Analysis", desc: "CM1–CM3, RTO, Inventory, Recon" },
  { step: 5, title: "Dashboard", desc: "KPIs, charts, tables & CSV export" },
  { step: 6, title: "BI & AI", desc: "Insights, alerts & recommendations" },
];

export function DataUploadTab({ data, onDataUpdated }: DataUploadTabProps) {
  const [selectedFiles, setSelectedFiles] = useState<Record<string, File | null>>({});
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const p = data.pipeline;

  const handleUpload = async () => {
    const formData = new FormData();
    let count = 0;
    for (const [k, file] of Object.entries(selectedFiles)) {
      if (file) {
        formData.append(k, file);
        count += 1;
      }
    }
    if (count === 0) {
      setStatusMsg({ type: "err", text: "Please select at least one CSV file to upload." });
      return;
    }

    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/process", { method: "POST", body: formData });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Upload processing failed");
      onDataUpdated(json);
      setStatusMsg({
        type: "ok",
        text: `Processed ${json.pipeline.total_rows} rows -> ${json.pipeline.valid_rows} valid, ${json.pipeline.rejected_rows} rejected, ${json.pipeline.duplicate_rows} duplicates skipped.`,
      });
    } catch (e) {
      setStatusMsg({ type: "err", text: e instanceof Error ? e.message : "Failed to process upload" });
    } finally {
      setBusy(false);
    }
  };

  const handleLoadSample = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/process", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to reload sample dataset");
      onDataUpdated(json);
      setSelectedFiles({});
      setStatusMsg({
        type: "ok",
        text: `Sample dataset re-processed: ${json.pipeline.valid_rows} valid rows, ${json.pipeline.rejected_rows} invalid rows isolated, ${json.pipeline.duplicate_rows} duplicates skipped.`,
      });
    } catch (e) {
      setStatusMsg({ type: "err", text: e instanceof Error ? e.message : "Failed to reload sample data" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 6-Step Working Process */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">StockPilot 6-Step Working Process</h2>
            <p className="text-xs text-slate-500">All 6 stages active on the current dataset</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5" /> Last processed: {data.meta.generated_at.replace("T", " ")}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {PIPELINE_STEPS.map((s, idx) => (
            <div key={s.step} className="relative rounded-lg border border-slate-200/80 bg-slate-50/80 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold tracking-wider text-indigo-600 uppercase">Step {s.step}</span>
                {idx < PIPELINE_STEPS.length - 1 && (
                  <ArrowRight className="hidden h-3.5 w-3.5 text-slate-300 lg:block" />
                )}
              </div>
              <div className="mt-1 text-xs font-semibold text-slate-900">{s.title}</div>
              <div className="mt-0.5 text-[11px] leading-snug text-slate-500">{s.desc}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Upload & Templates */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Upload Standard CSV Templates</h2>
            <p className="text-xs text-slate-500">
              Upload one or more CSVs — partial uploads automatically fall back to the active sample files for missing tables.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleLoadSample}
              disabled={busy}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} /> Reload Sample Dataset
            </button>
            <button
              onClick={handleUpload}
              disabled={busy}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <UploadCloud className="h-3.5 w-3.5" /> {busy ? "Processing..." : "Run Pipeline"}
            </button>
          </div>
        </div>

        {statusMsg && (
          <div
            className={`mb-4 rounded-lg px-3.5 py-2.5 text-xs font-medium ${
              statusMsg.type === "ok"
                ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                : "bg-rose-50 text-rose-800 ring-1 ring-rose-200"
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {TEMPLATES.map((t) => {
            const stats = p.files[t.key];
            const picked = selectedFiles[t.key];
            return (
              <div
                key={t.key}
                className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="h-4 w-4 text-indigo-600" />
                      <span className="text-xs font-semibold text-slate-900">{t.label}</span>
                    </div>
                    <a
                      href={`/api/download?file=template_${t.key}`}
                      className="flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline"
                    >
                      <Download className="h-3 w-3" /> Template
                    </a>
                  </div>
                  <p className="mt-1.5 font-mono text-[10px] leading-relaxed text-slate-500">{t.desc}</p>
                  {stats && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] font-medium">
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-700">{stats.valid} valid</span>
                      {stats.duplicates > 0 && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">{stats.duplicates} dup</span>
                      )}
                      {stats.rejected > 0 && (
                        <span className="rounded bg-rose-100 px-1.5 py-0.5 text-rose-700">{stats.rejected} rejected</span>
                      )}
                    </div>
                  )}
                </div>

                <label className="mt-3 flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-xs text-slate-600 transition hover:border-indigo-400 hover:text-indigo-700">
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      setSelectedFiles((prev) => ({ ...prev, [t.key]: file }));
                    }}
                  />
                  <span className="truncate">{picked ? picked.name : `Choose ${t.key}.csv`}</span>
                </label>
              </div>
            );
          })}
        </div>
      </div>

      {/* Validation & Error Report */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <h2 className="text-sm font-semibold text-slate-900">
                Data Validation Log ({formatInt(p.rejected_rows)} rejected · {formatInt(p.duplicate_rows)} duplicates skipped)
              </h2>
            </div>
            <p className="text-xs text-slate-500">Zero silent data loss — every skipped or rejected row is explained below</p>
          </div>
          <a
            href="/api/download?file=error_report"
            className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" /> Download error_report.csv
          </a>
        </div>

        {data.validation_issues.length === 0 ? (
          <div className="rounded-lg bg-emerald-50 p-4 text-xs text-emerald-800">
            All rows passed validation with zero errors or duplicates!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                  <th className="py-2 pr-3">File</th>
                  <th className="px-3 py-2">Row</th>
                  <th className="px-3 py-2">Severity</th>
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Key</th>
                  <th className="pl-3 py-2">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.validation_issues.map((issue, idx) => (
                  <tr key={`${issue.file_type}-${issue.row_number}-${idx}`} className="hover:bg-slate-50/80">
                    <td className="py-2 pr-3 font-mono text-[11px] text-slate-700">{issue.file_type}.csv</td>
                    <td className="px-3 py-2 tabular-nums text-slate-600">#{issue.row_number}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          issue.severity === "error"
                            ? "bg-rose-100 text-rose-700"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {issue.severity}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] font-medium text-slate-800">{issue.error_code}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-500">{issue.raw_key}</td>
                    <td className="pl-3 py-2 text-slate-700">{issue.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
