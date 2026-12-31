import { NextRequest, NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { DashboardData } from "@/types/stockpilot";

const TEMPLATE_FILES = new Set([
  "sku_costs",
  "orders",
  "returns",
  "settlements",
  "ad_spend",
  "inventory",
]);

function csvEscape(v: unknown): string {
  const s = String(v ?? "");
  return s.includes(",") || s.includes('"') || s.includes("\n")
    ? `"${s.replace(/"/g, '""')}"`
    : s;
}

export async function GET(req: NextRequest) {
  const file = req.nextUrl.searchParams.get("file") ?? "";
  const root = process.cwd();

  try {
    if (file === "error_report") {
      const content = await readFile(path.join(root, "data", "output", "error_report.csv"), "utf-8");
      return new NextResponse(content, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="stockpilot_error_report.csv"',
        },
      });
    }

    if (file === "summary_report") {
      const content = await readFile(path.join(root, "data", "output", "summary_report.csv"), "utf-8");
      return new NextResponse(content, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="stockpilot_summary_report.csv"',
        },
      });
    }

    if (file === "discrepancies") {
      const raw = await readFile(path.join(root, "data", "output", "dashboard_data.json"), "utf-8");
      const data = JSON.parse(raw) as DashboardData;
      const headers = [
        "order_id", "order_date", "settlement_date", "channel", "sku",
        "payment_mode", "order_status", "expected_fee", "charged_fee",
        "fee_variance", "expected_net", "net_settled", "settlement_variance",
        "bank_utr", "status",
      ];
      const rows = [
        headers.join(","),
        ...data.reconciliation.discrepancies.map((d) =>
          headers.map((h) => csvEscape(d[h as keyof typeof d])).join(",")
        ),
      ].join("\n");
      return new NextResponse(rows, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="stockpilot_reconciliation_discrepancies.csv"',
        },
      });
    }

    if (file.startsWith("template_")) {
      const name = file.replace("template_", "");
      if (!TEMPLATE_FILES.has(name)) {
        return NextResponse.json({ error: "Invalid template" }, { status: 400 });
      }
      const content = await readFile(path.join(root, "data", "templates", `${name}.csv`), "utf-8");
      return new NextResponse(content, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${name}_template.csv"`,
        },
      });
    }

    return NextResponse.json({ error: "Unsupported download key" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}
