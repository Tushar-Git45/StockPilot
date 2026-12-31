import { readFile } from "node:fs/promises";
import path from "node:path";
import type { DashboardData } from "@/types/stockpilot";
import { StockPilotApp } from "@/components/StockPilotApp";

export const dynamic = "force-dynamic";

async function loadInitialDashboard(): Promise<DashboardData> {
  const filePath = path.join(process.cwd(), "data", "output", "dashboard_data.json");
  const raw = await readFile(filePath, "utf-8");
  return JSON.parse(raw) as DashboardData;
}

export default async function HomePage() {
  const initialData = await loadInitialDashboard();
  return <StockPilotApp initialData={initialData} />;
}
