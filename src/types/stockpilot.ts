export interface PipelineFileStats {
  total: number;
  valid: number;
  rejected: number;
  duplicates: number;
}

export interface ValidationIssue {
  file_type: string;
  row_number: number;
  severity: "error" | "warning";
  error_code: string;
  reason: string;
  raw_key: string;
}

export interface Kpis {
  gross_sales: number;
  discounts: number;
  cancellations: number;
  refunds: number;
  net_sales: number;
  cogs: number;
  cm1: number;
  cm1_pct: number;
  packaging_cost: number;
  forward_shipping: number;
  reverse_shipping: number;
  marketplace_fees: number;
  cm2: number;
  cm2_pct: number;
  ad_spend: number;
  attributed_revenue: number;
  roas: number;
  new_customers: number;
  cac: number;
  cm2_per_order: number;
  cm3: number;
  cm3_pct: number;
  rto_cod_loss: number;
  total_orders: number;
  cancelled_orders: number;
  returned_orders: number;
  rto_orders: number;
  rto_rate_pct: number;
  return_rate_pct: number;
  cod_share_pct: number;
  units_ordered: number;
  units_returned: number;
  aov: number;
  negative_margin_skus: number;
  inventory_value: number;
  inventory_available_units: number;
  inventory_counts: {
    stockout_risk: number;
    low_stock: number;
    healthy: number;
    slow_moving: number;
    dead_stock: number;
  };
  bank_settled: number;
  fee_overcharge_total: number;
  settlement_match_rate_pct: number;
}

export interface DailyPoint {
  date: string;
  orders: number;
  gross_sales: number;
  net_sales: number;
  cm1: number;
  cm2: number;
  ad_spend: number;
  cm3: number;
  rto_cod_loss: number;
}

export interface ChannelMetric {
  channel: string;
  orders: number;
  units: number;
  gross_sales: number;
  discounts: number;
  cancellations: number;
  refunds: number;
  net_sales: number;
  cogs: number;
  cm1: number;
  cm2: number;
  cm2_pct: number;
  ad_spend: number;
  attributed_revenue: number;
  roas: number;
  new_customers: number;
  cac: number;
  cm3: number;
  cm3_pct: number;
  fees: number;
  shipping: number;
  rto_orders: number;
  rto_rate_pct: number;
  cod_share_pct: number;
  rto_cod_loss: number;
  fee_variance: number;
}

export interface SkuMetric {
  sku: string;
  product_name: string;
  category: string;
  unit_cogs: number;
  mrp: number;
  orders: number;
  units_ordered: number;
  units_returned: number;
  gross_sales: number;
  discounts: number;
  refunds: number;
  net_sales: number;
  cogs: number;
  packaging: number;
  shipping: number;
  fees: number;
  cm1: number;
  cm1_pct: number;
  cm2: number;
  cm2_pct: number;
  ad_spend_alloc: number;
  cm3: number;
  cm3_pct: number;
  rto_orders: number;
  rto_cod_loss: number;
  negative_margin: boolean;
  avg_selling_price: number;
}

export interface InventoryItem {
  snapshot_date: string;
  sku: string;
  product_name: string;
  category: string;
  location: string;
  on_hand_qty: number;
  reserved_qty: number;
  available_qty: number;
  reorder_level: number;
  lead_time_days: number;
  unit_cogs: number;
  inventory_value: number;
  daily_velocity: number;
  days_of_cover: number | null;
  status: "Stockout Risk" | "Low Stock" | "Healthy" | "Slow Moving" | "Dead Stock";
  suggested_reorder_qty: number;
  avg_selling_price: number;
}

export interface ReconciliationSummary {
  settled_orders_count: number;
  matched_orders_count: number;
  match_rate_pct: number;
  fee_overcharge_count: number;
  under_settled_count: number;
  over_settled_count: number;
  pending_orders_count: number;
  pending_amount_estimate: number;
  expected_fee_settled: number;
  charged_fee_settled: number;
  fee_variance_total: number;
  fee_overcharge_total: number;
  total_bank_settled: number;
  total_tcs_tds: number;
  total_refund_deducted: number;
}

export interface DiscrepancyRow {
  order_id: string;
  order_date: string;
  settlement_date: string;
  channel: string;
  sku: string;
  payment_mode: string;
  order_status: string;
  expected_fee: number;
  charged_fee: number;
  fee_variance: number;
  expected_net: number;
  net_settled: number;
  settlement_variance: number;
  bank_utr: string;
  status: "Fee Overcharge" | "Under-settled" | "Over-settled" | "Pending Settlement";
}

export interface ReturnReasonRow {
  return_type: string;
  reason: string;
  count: number;
  units: number;
  refund_amount: number;
  reverse_shipping: number;
}

export interface InsightCard {
  id: string;
  severity: "critical" | "warning" | "info";
  category: "profitability" | "reconciliation" | "rto" | "marketing" | "inventory";
  title: string;
  what_happened: string;
  why: string;
  action: string;
  impact_inr: number;
}

export interface DashboardData {
  meta: {
    generated_at: string;
    period_start: string;
    period_end: string;
    window_days: number;
    currency: string;
  };
  pipeline: {
    files: Record<string, PipelineFileStats>;
    total_rows: number;
    valid_rows: number;
    rejected_rows: number;
    duplicate_rows: number;
    error_count: number;
    warning_count: number;
  };
  validation_issues: ValidationIssue[];
  kpis: Kpis;
  daily_trend: DailyPoint[];
  channels: ChannelMetric[];
  skus: SkuMetric[];
  inventory: InventoryItem[];
  reconciliation: {
    summary: ReconciliationSummary;
    discrepancies: DiscrepancyRow[];
  };
  returns_by_reason: ReturnReasonRow[];
  insights: InsightCard[];
}

export type NavTab =
  | "overview"
  | "sales"
  | "profit"
  | "inventory"
  | "reconciliation"
  | "insights"
  | "data";
