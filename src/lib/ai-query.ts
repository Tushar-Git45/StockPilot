import type { DashboardData } from "@/types/stockpilot";
import { formatINR, formatPct } from "@/lib/format";

export interface AiAnswer {
  headline: string;
  body: string;
  bullets: string[];
  action: string;
}

/**
 * Deterministic, data-grounded analytical responder for "Ask StockPilot".
 * Supports English and Hinglish queries without hallucinating numbers.
 */
export function answerBusinessQuestion(rawQuery: string, data: DashboardData): AiAnswer {
  const q = rawQuery.trim().toLowerCase();
  const k = data.kpis;
  const rs = data.reconciliation.summary;

  if (!k || !k.total_orders) {
    return {
      headline: "No active dataset loaded",
      body: "Upload your business CSV files or load the sample dataset from the Data Upload tab first.",
      bullets: [],
      action: "Open Data Upload & Pipeline to run Step 1–6.",
    };
  }

  // Profit / CM3 / margin / loss questions
  if (/cm3|cm2|cm1|profit|margin|loss|kam|negative|paisa|ad\s*spend|roas|cac/.test(q)) {
    const negSkus = data.skus.filter((s) => s.negative_margin);
    const worstCh = [...data.channels].sort((a, b) => a.cm3 - b.cm3)[0];
    return {
      headline: `Net contribution (CM3) is ${formatINR(k.cm3)} (${formatPct(k.cm3_pct)} of Net Sales)`,
      body: `From ${formatINR(k.net_sales)} Net Sales, product margin (CM1) is healthy at ${formatINR(k.cm1)} (${formatPct(k.cm1_pct)}). Fulfilment & marketplace fees leave ${formatINR(k.cm2)} CM2, and ${formatINR(k.ad_spend)} in ad spend moves CM3 to ${formatINR(k.cm3)}.`,
      bullets: [
        `Weakest channel after ads: ${worstCh.channel} (CM3 ${formatINR(worstCh.cm3)}, ROAS ${worstCh.roas.toFixed(2)}x, CAC ${formatINR(worstCh.cac)})`,
        `Average CM2 per order is ${formatINR(k.cm2_per_order)} vs blended CAC of ${formatINR(k.cac)}`,
        negSkus.length
          ? `Negative-margin SKU(s): ${negSkus.map((s) => `${s.sku} (${formatINR(s.cm2)})`).join(", ")}`
          : "No SKUs are negative at CM2 level right now.",
      ],
      action: `Pause/trim low-ROAS campaigns on ${worstCh.channel} and review pricing or courier slabs on negative-margin SKUs to swing CM3 positive.`,
    };
  }

  // Reconciliation / fees / settlement / bank / payment
  if (/reconcil|fee|overcharge|settle|bank|utr|payment|refund|deduction|mismatch/.test(q)) {
    const overChannels = [...data.channels]
      .filter((c) => c.fee_variance > 0)
      .sort((a, b) => b.fee_variance - a.fee_variance);
    return {
      headline: `${formatPct(rs.match_rate_pct)} bank settlement match rate — ${formatINR(rs.fee_overcharge_total)} overcharged`,
      body: `Out of ${rs.settled_orders_count} settled orders, ${rs.matched_orders_count} matched within tolerance. Total bank payouts received: ${formatINR(rs.total_bank_settled)} (after ${formatINR(rs.total_tcs_tds)} TCS/TDS and ${formatINR(rs.total_refund_deducted)} refund deductions).`,
      bullets: [
        `${rs.fee_overcharge_count} orders had marketplace fee overcharges (${formatINR(rs.fee_overcharge_total)} claimable)`,
        `${rs.under_settled_count} orders under-settled; ${rs.pending_orders_count} delivered orders overdue (est. ${formatINR(rs.pending_amount_estimate)})`,
        overChannels.length
          ? `Top fee variance channels: ${overChannels.slice(0, 3).map((c) => `${c.channel} (+${formatINR(c.fee_variance)})`).join(", ")}`
          : "No significant channel fee variance detected.",
      ],
      action: "Export the Discrepancies CSV from the Reconciliation tab and raise weight-slab/commission dispute tickets within 30 days.",
    };
  }

  // Inventory / stockout / slow / dead stock / khatam
  if (/stock|inventory|reorder|slow|dead|khatam|cover|warehouse|sku/.test(q) && !/top|best|selling|bike/.test(q)) {
    const risk = data.inventory.filter((i) => i.status === "Stockout Risk" || i.status === "Low Stock");
    const dead = data.inventory.filter((i) => i.status === "Dead Stock" || i.status === "Slow Moving");
    const locked = dead.reduce((acc, i) => acc + i.inventory_value, 0);
    return {
      headline: `${risk.length} SKU(s) need urgent reorder; ${formatINR(locked)} tied in slow/dead stock`,
      body: `Total inventory value at cost is ${formatINR(k.inventory_value)} across ${k.inventory_available_units} available units.`,
      bullets: [
        risk.length
          ? `Urgent: ${risk.slice(0, 4).map((i) => `${i.product_name} (${i.available_qty} left, ${i.days_of_cover?.toFixed(1) ?? "0"}d cover)`).join("; ")}`
          : "No SKUs are currently at stockout risk.",
        dead.length
          ? `Slow/Dead: ${dead.map((i) => `${i.sku} (${formatINR(i.inventory_value)})`).join(", ")}`
          : "No slow-moving or dead stock detected.",
      ],
      action: risk.length
        ? `Place purchase orders for ${risk.slice(0, 3).map((i) => `${i.suggested_reorder_qty} units of ${i.sku}`).join(", ")} and run clearance bundles for dead stock.`
        : "Focus on liquidating slow-moving inventory to free working capital.",
    };
  }

  // RTO / COD / return
  if (/rto|cod|return|doorstep|refus|courier|shipping/.test(q)) {
    const worstRto = [...data.channels].sort((a, b) => b.rto_cod_loss - a.rto_cod_loss)[0];
    const topReason = data.returns_by_reason[0];
    return {
      headline: `RTO & COD leakage cost ${formatINR(k.rto_cod_loss)} (${formatPct(k.rto_rate_pct)} RTO rate)`,
      body: `COD accounts for ${formatPct(k.cod_share_pct)} of active orders. Forward + reverse shipping totalled ${formatINR(k.forward_shipping + k.reverse_shipping)}.`,
      bullets: [
        `${k.rto_orders} RTO orders and ${k.returned_orders} customer returns (${k.units_returned} units returned)`,
        worstRto ? `Highest RTO loss channel: ${worstRto.channel} (${formatINR(worstRto.rto_cod_loss)}, ${formatPct(worstRto.rto_rate_pct)} RTO)` : "",
        topReason ? `Top return reason: "${topReason.reason}" (${topReason.count} incidents)` : "",
      ].filter(Boolean),
      action: `Add OTP/WhatsApp verification on ${worstRto?.channel ?? "high-RTO"} COD orders above ₹999 and incentivize prepaid checkout.`,
    };
  }

  // Default / Sales / Top products / Channels overview
  const topSkus = [...data.skus].sort((a, b) => b.net_sales - a.net_sales).slice(0, 3);
  const bestCh = [...data.channels].sort((a, b) => b.cm2 - a.cm2)[0];
  return {
    headline: `${k.total_orders} orders generated ${formatINR(k.net_sales)} Net Sales (AOV ${formatINR(k.aov)})`,
    body: `Gross sales were ${formatINR(k.gross_sales)} before ${formatINR(k.discounts)} discounts, ${formatINR(k.cancellations)} cancellations, and ${formatINR(k.refunds)} refunds.`,
    bullets: [
      `Top SKUs: ${topSkus.map((s) => `${s.product_name} (${formatINR(s.net_sales)})`).join(", ")}`,
      `Most profitable channel (CM2): ${bestCh.channel} at ${formatINR(bestCh.cm2)} (${formatPct(bestCh.cm2_pct)})`,
      `Top alert: ${data.insights[0]?.title ?? "All clear"}`,
    ],
    action: data.insights[0]?.action ?? "Keep monitoring weekly CM2/CM3 and reconciliation match rate.",
  };
}
