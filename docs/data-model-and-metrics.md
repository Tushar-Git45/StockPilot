# StockPilot — Frozen Data Model & Calculation Rules (v1.0 MVP)

This specification freezes the canonical data model, validation rules, deduplication keys, and financial/operational calculation formulas for StockPilot's MVP.

> Scope note: Built for Indian D2C brands and growing retail/e-commerce sellers across **Amazon**, **Flipkart**, **Myntra**, **Shopify**, and **Retail Excel** outlets, covering all 5 core areas plus lightweight Inventory Analytics (Stock Snapshot) without full ERP complexity.

---

## 1. Standard Input Templates (6 CSV Files)

| Template | File | Idempotent Deduplication Key | Required Columns |
| --- | --- | --- | --- |
| **SKU Costs** | `sku_costs.csv` | `sku` | `sku`, `product_name`, `category`, `unit_cogs`, `packaging_cost`, `mrp` |
| **Orders** | `orders.csv` | `(order_id, sku)` | `order_id`, `order_date`, `channel`, `sku`, `quantity`, `gross_amount`, `discount`, `order_status`, `payment_mode`, `expected_fee`, `shipping_cost`, `customer_id` |
| **Returns** | `returns.csv` | `(return_id, order_id, sku)` | `return_id`, `order_id`, `return_date`, `channel`, `sku`, `quantity`, `refund_amount`, `return_type`, `reverse_shipping_cost`, `recoverable`, `reason` |
| **Settlements** | `settlements.csv` | `(settlement_id, order_id)` | `settlement_id`, `settlement_date`, `channel`, `order_id`, `gross_collected`, `charged_fee`, `tax_tcs_tds`, `refund_deduction`, `net_settled`, `bank_utr` |
| **Ad Spend** | `ad_spend.csv` | `(date, channel, campaign_id)` | `date`, `channel`, `campaign_id`, `campaign_name`, `ad_spend`, `attributed_revenue`, `new_customers` |
| **Inventory Snapshot** | `inventory.csv` | `(snapshot_date, sku, location)` | `snapshot_date`, `sku`, `location`, `on_hand_qty`, `reserved_qty`, `reorder_level`, `lead_time_days` |

### Allowed Enumerations
- `channel`: `Amazon`, `Flipkart`, `Myntra`, `Shopify`, `Retail Excel`
- `order_status`: `Delivered`, `Cancelled`, `Returned`, `RTO`, `In Transit`
- `payment_mode`: `Prepaid`, `COD`
- `return_type`: `Customer Return`, `RTO`
- `recoverable`: `Yes`, `No`

---

## 2. Data Validation & Cleaning Rules (Zero Silent Data Loss)

Every uploaded file is validated row-by-row. **Valid rows** enter the canonical dataset; **rejected rows** are isolated and written to `error_report.csv` with `file_type`, `row_number`, `error_code`, `reason`, and `raw_key`.

| Error Code | Condition | Action |
| --- | --- | --- |
| `MISSING_REQUIRED` | Any required column is empty / null | Reject row |
| `INVALID_DATE` | Date cannot be parsed (`YYYY-MM-DD`, `DD-MM-YYYY`, `DD/MM/YYYY`) | Reject row |
| `INVALID_NUMBER` | Numeric field is non-numeric or negative (where disallowed) | Reject row |
| `DUPLICATE_ROW` | Deduplication key already seen (within file or repeated upload) | Skip duplicate, log warning |
| `UNMATCHED_SKU` | `sku` does not exist in `sku_costs.csv` | Reject from COGS/margin or flag exception |
| `INCONSISTENT_AMOUNT` | `discount > gross_amount`, or `gross_amount == 0` for non-cancelled order | Reject row |
| `UNKNOWN_CHANNEL` | Channel not in supported list | Normalize case; reject if unrecognized |

---

## 3. Core Metric Logic

### Area 1 — Sales Analytics
- **Gross Sales** = Sum of `gross_amount` across non-cancelled orders (and tracked separately for cancelled).
- **Discounts** = Sum of `discount` on non-cancelled orders.
- **Cancellations** = Sum of `(gross_amount - discount)` where `order_status = 'Cancelled'`.
- **Refunds / Returns** = Sum of `refund_amount` from validated `returns.csv`.
- **Net Sales** = `Gross Sales (all orders) - Discounts - Cancellations - Refunds/Returns`.
  *(Consistent across overview, SKU table, channel table, and CSV exports.)*
- **Total Orders** = Count of unique non-cancelled `order_id` values.
- **Units Sold** = Sum of `quantity` on non-cancelled orders minus returned units (`Units Net`).
- **AOV (Average Order Value)** = `(Gross Sales - Discounts) / Non-Cancelled Orders`.

### Area 2 — Expense & Profit Analytics
- **COGS (Product Cost)** = Sum over net kept units (`ordered_qty - recoverable_returned_qty`) × `unit_cogs`.
  *(Damaged/unrecoverable returns keep their COGS as RTO/return loss.)*
- **CM1 (Gross Margin / Product Margin)** = `Net Sales - Product COGS`.
- **Fulfilment & Variable Channel Costs**:
  - `packaging_cost` × shipped non-cancelled units
  - `shipping_cost` (forward logistics)
  - `reverse_shipping_cost` (from returns)
  - Marketplace / payment fees (`charged_fee` when settled, else `expected_fee`)
- **CM2 (Contribution Margin after Fulfilment & Fees)** = `CM1 - (packaging + forward_shipping + reverse_shipping + marketplace_fees)`.
- **Ad Spend** = Sum of `ad_spend` from validated `ad_spend.csv` (allocated to channel totals; also shown as CAC & ROAS).
- **CM3 (Contribution Margin after Marketing)** = `CM2 - Ad Spend`.
- **RTO / COD Impact** = For all `RTO` orders/returns: `forward_shipping_cost + reverse_shipping_cost + non_recoverable_fees + unrecoverable_cogs`.
- **CAC vs Revenue** = `Total Ad Spend / New Customers Acquired` vs `AOV` and `CM2 per order`.
- **Negative-Margin SKU** = Any SKU where `CM2 < 0` or `CM3 < 0` (channel-allocated ad spend).

### Area 3 — Inventory Analytics
- **Available Stock** = `max(0, on_hand_qty - reserved_qty)`.
- **Inventory Value (at cost)** = `on_hand_qty × unit_cogs`.
- **Daily Sales Velocity** = `Units Sold (non-cancelled) / Analysis Window Days`.
- **Days of Cover (DoC)** = `Available Stock / Daily Sales Velocity` (capped/labeled `No Sales` when velocity = 0).
- **Stock Health Classification**:
  - `Stockout Risk`: Available Stock = 0 OR DoC < `lead_time_days`
  - `Low Stock`: Available Stock ≤ `reorder_level` OR DoC < `lead_time_days + 10`
  - `Slow Moving`: DoC > 90 days (with some sales)
  - `Dead Stock`: Available Stock > 0 AND 0 sales in period
  - `Healthy`: Everything else
- **Suggested Reorder Qty** = `max(0, ceil(Daily Velocity × (lead_time_days + 30)) - Available Stock)` for `Stockout Risk` / `Low Stock`.

### Area 4 — Transaction & Reconciliation
- For each order present in `settlements.csv`:
  - **Fee Variance** = `charged_fee - expected_fee` (positive = marketplace overcharged).
  - **Expected Net Payout** = `(gross_amount - discount) - expected_fee - refund_amount - tax_tcs_tds`.
  - **Settlement Variance** = `net_settled - Expected Net Payout` (negative = under-settled / leakage).
  - **Reconciliation Status**:
    - `Fee Overcharge`: `fee_variance > ₹5`
    - `Under-settled`: `abs(settlement_variance) > ₹10` and `settlement_variance < 0`
    - `Over-settled`: `settlement_variance > ₹10`
    - `Matched`: Within tolerance (`|fee_variance| ≤ ₹5` and `|settlement_variance| ≤ ₹10`)
- Orders delivered > 7 days ago with no settlement record are flagged **`Pending Settlement`**.
- **Bank Settlement Match %** = `Matched Orders / Settled Orders × 100`.

### Area 5 — Business Intelligence & AI (Exception Rules)
Automated diagnostic engine emits prioritized, ₹-quantified insights with **What happened**, **Why**, **₹ Impact**, and **Action**:
1. **Negative-Margin SKUs** — SKUs losing money at CM2 (COGS + shipping + fees exceed net sales).
2. **Fee Overcharge Disputes** — Channels/orders where marketplace charged fees exceed rate card.
3. **High RTO / COD Leakage** — Channels or SKUs with RTO rate ≥ 15% and significant logistics loss.
4. **Ad Spend Efficiency** — Channels with ROAS < 2.0x or negative CM3.
5. **Stockout / Reorder Urgent** — High-velocity SKUs with insufficient Days of Cover.
6. **Dead / Slow-Moving Capital** — Inventory capital locked in slow/dead SKUs.
7. **Pending Bank Settlements** — Overdue delivered orders not yet settled by marketplaces.
