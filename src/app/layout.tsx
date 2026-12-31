import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "StockPilot — AI Operating Intelligence for Indian Businesses",
  description:
    "Unified sales, CM1/CM2/CM3 profitability, inventory analytics, marketplace fee reconciliation, and AI business intelligence for growing Indian retail and D2C brands.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
