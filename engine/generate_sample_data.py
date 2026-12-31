"""Generate a realistic 30-day Indian D2C & Retail sample dataset for StockPilot.

Includes deliberate real-world data quality issues (duplicate rows, missing SKU,
invalid date, unmatched SKU, fee overcharges, high-RTO COD SKUs, negative-margin SKU,
low-stock fast movers, and dead stock) so the full 6-step pipeline can be verified.
"""

from __future__ import annotations

import csv
import random
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SAMPLE_DIR = ROOT / "data" / "sample"

SEED = 42
END_DATE = date(2026, 12, 30)
START_DATE = END_DATE - timedelta(days=29)  # 30-day window

SKUS = [
    # sku, name, category, unit_cogs, packaging_cost, mrp, avg_sell_price, weight_demand
    ("SP-KURTA-IND", "Indigo Cotton Kurta Set", "Apparel", 420, 28, 1599, 1299, 1.35),
    ("SP-BOTTLE-COP", "Hammered Copper Bottle 1L", "Home & Kitchen", 260, 24, 1199, 899, 1.55),
    ("SP-BEDSH-BAM", "Bamboo Queen Bedsheet Set", "Home & Kitchen", 690, 42, 2499, 1899, 0.90),
    ("SP-FACEW-NEM", "Neem & Tulsi Face Wash 150ml", "Beauty", 95, 16, 499, 399, 1.80),
    ("SP-LUNCH-STL", "Insulated Steel Lunch Box", "Home & Kitchen", 310, 26, 1299, 999, 1.10),
    ("SP-CHAI-MSL", "Assam Masala Chai Blend 500g", "Grocery", 180, 18, 699, 549, 1.65),
    ("SP-YOGA-PRO", "Cork Anti-Slip Yoga Mat", "Fitness", 540, 45, 1999, 1499, 0.85),
    ("SP-WALL-LTH", "Minimalist Leather Wallet", "Accessories", 390, 25, 1499, 899, 0.70),  # thin margin after fees/ads
    ("SP-MUG-CER", "Handcrafted Ceramic Mug Set (2)", "Home & Kitchen", 360, 55, 899, 649, 0.75),  # negative CM2 due to high shipping/breakage
    ("SP-LAMP-LED", "Rechargeable LED Study Lamp", "Electronics", 480, 38, 1799, 1299, 0.65),
    ("SP-SCARF-SLK", "Banarasi Silk Blend Stole", "Apparel", 520, 24, 1899, 1499, 0.0),  # dead stock
    ("SP-SERUM-VTC", "Vitamin C Glow Serum 30ml", "Beauty", 170, 18, 899, 699, 1.25),
    ("SP-TOWEL-COT", "Organic Bath Towel Pack (2)", "Home & Kitchen", 340, 30, 1299, 999, 0.20),  # slow moving
    ("SP-BELT-REV", "Reversible Formal Leather Belt", "Accessories", 250, 22, 1199, 849, 0.55),
]

CHANNELS = [
    # name, weight, commission_pct, cod_share, rto_rate_cod, return_rate_all, avg_shipping
    ("Amazon", 0.34, 0.165, 0.32, 0.14, 0.07, 78),
    ("Flipkart", 0.26, 0.155, 0.48, 0.22, 0.09, 72),
    ("Myntra", 0.14, 0.215, 0.38, 0.18, 0.13, 82),
    ("Shopify", 0.18, 0.025, 0.44, 0.24, 0.06, 85),
    ("Retail Excel", 0.08, 0.012, 0.00, 0.00, 0.02, 0),
]

RETURN_REASONS_CUST = [
    "Size mismatch",
    "Color slightly different",
    "Damaged in transit",
    "Changed mind",
    "Quality below expectation",
]
RETURN_REASONS_RTO = [
    "Customer unavailable",
    "COD refused at doorstep",
    "Incorrect address",
    "Fake/unverified phone number",
]


def write_csv(path: Path, headers: list[str], rows: list[list[object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(headers)
        writer.writerows(rows)


def main() -> None:
    rng = random.Random(SEED)
    SAMPLE_DIR.mkdir(parents=True, exist_ok=True)

    # 1. SKU Costs
    sku_rows = [
        [sku, name, cat, cogs, pack, mrp]
        for sku, name, cat, cogs, pack, mrp, _, _ in SKUS
    ]
    write_csv(
        SAMPLE_DIR / "sku_costs.csv",
        ["sku", "product_name", "category", "unit_cogs", "packaging_cost", "mrp"],
        sku_rows,
    )

    sellable_skus = [s for s in SKUS if s[7] > 0]
    sku_weights = [s[7] for s in sellable_skus]
    sku_map = {s[0]: s for s in SKUS}

    chan_names = [c[0] for c in CHANNELS]
    chan_weights = [c[1] for c in CHANNELS]
    chan_map = {c[0]: c for c in CHANNELS}

    order_rows: list[list[object]] = []
    return_rows: list[list[object]] = []
    settlement_rows: list[list[object]] = []

    order_counter = 1001
    return_counter = 501
    settlement_counter = 8001

    for day_offset in range(30):
        cur_date = START_DATE + timedelta(days=day_offset)
        # Weekend lift for Indian retail/e-com
        is_weekend = cur_date.weekday() >= 5
        num_orders = rng.randint(18, 25) if is_weekend else rng.randint(12, 19)

        for _ in range(num_orders):
            order_id = f"OD{cur_date.strftime('%y%m%d')}-{order_counter}"
            order_counter += 1

            ch_name = rng.choices(chan_names, weights=chan_weights, k=1)[0]
            _, _, comm_pct, cod_share, rto_rate_cod, cust_ret_rate, avg_ship = chan_map[ch_name]

            sku_tuple = rng.choices(sellable_skus, weights=sku_weights, k=1)[0]
            sku, _, _, unit_cogs, _, mrp, avg_price, _ = sku_tuple

            # Ceramic mugs frequently shipped with heavy protective shipping & slight discount
            qty = rng.choices([1, 2, 3], weights=[0.78, 0.17, 0.05], k=1)[0]
            gross_amount = round(avg_price * qty, 2)
            disc_pct = rng.uniform(0.0, 0.12)
            if sku == "SP-WALL-LTH":
                disc_pct = rng.uniform(0.10, 0.18)
            discount = round(gross_amount * disc_pct, 2)
            net_before_ret = gross_amount - discount

            payment_mode = "COD" if rng.random() < cod_share else "Prepaid"
            shipping_cost = 0.0 if avg_ship == 0 else round(avg_ship * (1 + 0.35 * (qty - 1)) + rng.uniform(-8, 12), 2)
            if sku == "SP-MUG-CER" and avg_ship > 0:
                shipping_cost = round(shipping_cost + 95, 2)  # fragile bulky box surcharge

            cod_fee = 25.0 if (payment_mode == "COD" and ch_name != "Retail Excel") else 0.0
            expected_fee = round(net_before_ret * comm_pct + cod_fee, 2)

            customer_id = f"CUST-{rng.randint(1000, 1420)}"

            # Decide order status
            r = rng.random()
            if r < 0.045:
                status = "Cancelled"
                expected_fee = 0.0
                shipping_cost = 0.0
            elif payment_mode == "COD" and r < 0.045 + rto_rate_cod:
                status = "RTO"
            elif r < 0.045 + (rto_rate_cod if payment_mode == "COD" else 0.0) + cust_ret_rate:
                status = "Returned"
            elif day_offset >= 28 and ch_name != "Retail Excel" and rng.random() < 0.45:
                status = "In Transit"
            else:
                status = "Delivered"

            order_rows.append([
                order_id,
                cur_date.isoformat(),
                ch_name,
                sku,
                qty,
                gross_amount,
                discount,
                status,
                payment_mode,
                expected_fee,
                shipping_cost,
                customer_id,
            ])

            # Generate returns for Returned & RTO orders
            refund_amt = 0.0
            if status in ("Returned", "RTO"):
                ret_date = cur_date + timedelta(days=rng.randint(4, 9))
                if ret_date > END_DATE:
                    ret_date = END_DATE
                ret_id = f"RET-{return_counter}"
                return_counter += 1
                is_rto = status == "RTO"
                rev_ship = 0.0 if avg_ship == 0 else round(shipping_cost * rng.uniform(0.75, 1.05), 2)
                # COD RTO doesn't trigger customer refund (customer never paid), but we track reverse logistics & unrecoverable loss
                refund_amt = 0.0 if (is_rto and payment_mode == "COD") else round(net_before_ret, 2)
                recoverable = "No" if (sku == "SP-MUG-CER" and rng.random() < 0.55) or rng.random() < 0.16 else "Yes"
                reason = rng.choice(RETURN_REASONS_RTO if is_rto else RETURN_REASONS_CUST)
                return_rows.append([
                    ret_id,
                    order_id,
                    ret_date.isoformat(),
                    ch_name,
                    sku,
                    qty,
                    refund_amt,
                    "RTO" if is_rto else "Customer Return",
                    rev_ship,
                    recoverable,
                    reason,
                ])

            # Generate settlements for eligible delivered/returned/RTO orders
            # Leave some delivered orders > 7 days old intentionally unsettled to trigger Pending Settlement alert
            days_old = (END_DATE - cur_date).days
            pending_flag = (status == "Delivered" and ch_name in ("Amazon", "Flipkart") and days_old >= 8 and rng.random() < 0.08)
            if status in ("Delivered", "Returned", "RTO") and not pending_flag:
                settle_date = cur_date + timedelta(days=0 if ch_name == "Retail Excel" else rng.randint(4, 8))
                if settle_date <= END_DATE:
                    sid = f"SET-{settlement_counter}"
                    settlement_counter += 1

                    # Deliberate marketplace fee overcharges (approx 16% of Amazon/Flipkart/Myntra orders)
                    overcharge = 0.0
                    if ch_name in ("Amazon", "Flipkart", "Myntra") and rng.random() < 0.18:
                        overcharge = round(rng.uniform(28, 115), 2)
                    charged_fee = round(expected_fee + overcharge, 2)

                    tax_tcs_tds = round(net_before_ret * 0.015, 2) if ch_name in ("Amazon", "Flipkart", "Myntra") else 0.0
                    gross_collected = 0.0 if (status == "RTO" and payment_mode == "COD") else net_before_ret
                    if status == "RTO" and payment_mode == "COD":
                        # Marketplace still debits forward/reverse handling fee on COD RTO
                        charged_fee = round(expected_fee * 0.35 + overcharge * 0.5, 2)
                        tax_tcs_tds = 0.0
                        refund_deduction = 0.0
                    else:
                        refund_deduction = refund_amt

                    # Occasional slight under-settlement on Flipkart/Amazon
                    shortfall = round(rng.uniform(20, 85), 2) if (ch_name in ("Flipkart", "Amazon") and rng.random() < 0.05) else 0.0
                    net_settled = round(gross_collected - charged_fee - tax_tcs_tds - refund_deduction - shortfall, 2)
                    bank_utr = f"UTR{ch_name[:2].upper()}{settle_date.strftime('%m%d')}{rng.randint(100000, 999999)}"

                    settlement_rows.append([
                        sid,
                        settle_date.isoformat(),
                        ch_name,
                        order_id,
                        gross_collected,
                        charged_fee,
                        tax_tcs_tds,
                        refund_deduction,
                        net_settled,
                        bank_utr,
                    ])

    # Deliberately inject messy rows to prove validation & error reporting without silent loss!
    # 1. Exact duplicate order row
    order_rows.append(list(order_rows[5]))
    # 2. Missing SKU
    order_rows.append(["OD261215-ERR1", "2026-12-15", "Amazon", "", 1, 999, 0, "Delivered", "Prepaid", 150, 75, "CUST-9001"])
    # 3. Invalid date
    order_rows.append(["OD261215-ERR2", "not-a-date", "Flipkart", "SP-KURTA-IND", 1, 1299, 0, "Delivered", "COD", 190, 72, "CUST-9002"])
    # 4. Unmatched SKU
    order_rows.append(["OD261218-ERR3", "2026-12-18", "Shopify", "SP-UNKNOWN-99", 2, 1598, 100, "Delivered", "Prepaid", 40, 85, "CUST-9003"])
    # 5. Inconsistent amount (discount > gross)
    order_rows.append(["OD261220-ERR4", "2026-12-20", "Myntra", "SP-BOTTLE-COP", 1, 899, 1200, "Delivered", "Prepaid", 120, 82, "CUST-9004"])

    # Duplicate settlement row
    settlement_rows.append(list(settlement_rows[2]))

    write_csv(
        SAMPLE_DIR / "orders.csv",
        [
            "order_id", "order_date", "channel", "sku", "quantity", "gross_amount",
            "discount", "order_status", "payment_mode", "expected_fee", "shipping_cost", "customer_id",
        ],
        order_rows,
    )
    write_csv(
        SAMPLE_DIR / "returns.csv",
        [
            "return_id", "order_id", "return_date", "channel", "sku", "quantity",
            "refund_amount", "return_type", "reverse_shipping_cost", "recoverable", "reason",
        ],
        return_rows,
    )
    write_csv(
        SAMPLE_DIR / "settlements.csv",
        [
            "settlement_id", "settlement_date", "channel", "order_id", "gross_collected",
            "charged_fee", "tax_tcs_tds", "refund_deduction", "net_settled", "bank_utr",
        ],
        settlement_rows,
    )

    # 4. Ad Spend
    ad_rows: list[list[object]] = []
    campaigns = [
        ("Amazon", "CMP-AMZ-SP", "Amazon Sponsored Products", 1600, 2900, 3.3, 6),
        ("Flipkart", "CMP-FLK-PLA", "Flipkart PLA Fest", 1100, 2100, 2.5, 4),
        ("Myntra", "CMP-MYN-VIS", "Myntra Visibility Boost", 900, 1500, 1.5, 2),  # low ROAS intentionally
        ("Shopify", "CMP-SHP-META", "Meta Advantage+ D2C", 1800, 3200, 2.2, 5),
    ]
    for day_offset in range(30):
        cur_date = START_DATE + timedelta(days=day_offset)
        for ch_name, cid, cname, min_s, max_s, base_roas, avg_nc in campaigns:
            spend = round(rng.uniform(min_s, max_s), 2)
            attr_rev = round(spend * (base_roas + rng.uniform(-0.35, 0.45)), 2)
            new_cust = max(1, int(round(avg_nc * (spend / ((min_s + max_s) / 2)) + rng.uniform(-1, 2))))
            ad_rows.append([cur_date.isoformat(), ch_name, cid, cname, spend, attr_rev, new_cust])

    write_csv(
        SAMPLE_DIR / "ad_spend.csv",
        ["date", "channel", "campaign_id", "campaign_name", "ad_spend", "attributed_revenue", "new_customers"],
        ad_rows,
    )

    # 5. Inventory Snapshot (mix of Stockout Risk, Low Stock, Healthy, Slow Moving, Dead Stock)
    stock_profiles = {
        "SP-KURTA-IND": (18, 4, 30, 12),     # Stockout risk / Low stock (fast mover)
        "SP-BOTTLE-COP": (11, 3, 35, 10),    # Stockout risk!
        "SP-BEDSH-BAM": (62, 6, 25, 14),     # Healthy
        "SP-FACEW-NEM": (140, 12, 50, 9),    # Healthy
        "SP-LUNCH-STL": (28, 4, 35, 11),     # Low stock
        "SP-CHAI-MSL": (92, 8, 40, 8),       # Healthy
        "SP-YOGA-PRO": (55, 5, 20, 14),      # Healthy
        "SP-WALL-LTH": (74, 4, 25, 12),      # Healthy
        "SP-MUG-CER": (68, 3, 20, 15),       # Healthy (but negative margin!)
        "SP-LAMP-LED": (46, 3, 20, 12),      # Healthy
        "SP-SCARF-SLK": (88, 0, 15, 18),     # Dead stock!
        "SP-SERUM-VTC": (22, 5, 35, 10),     # Low stock
        "SP-TOWEL-COT": (96, 2, 15, 14),     # Slow moving!
        "SP-BELT-REV": (48, 3, 18, 12),      # Healthy
    }
    inv_rows = []
    for sku, _, _, _, _, _, _, _ in SKUS:
        on_hand, reserved, reorder, lead = stock_profiles[sku]
        loc = "Mumbai Warehouse" if sku in ("SP-KURTA-IND", "SP-FACEW-NEM", "SP-SERUM-VTC", "SP-WALL-LTH") else "Delhi NCR Hub"
        inv_rows.append([END_DATE.isoformat(), sku, loc, on_hand, reserved, reorder, lead])

    write_csv(
        SAMPLE_DIR / "inventory.csv",
        ["snapshot_date", "sku", "location", "on_hand_qty", "reserved_qty", "reorder_level", "lead_time_days"],
        inv_rows,
    )

    print(
        f"Generated sample dataset in {SAMPLE_DIR}:\n"
        f"  sku_costs:   {len(sku_rows)} rows\n"
        f"  orders:      {len(order_rows)} rows (incl. 5 deliberate bad/duplicate rows)\n"
        f"  returns:     {len(return_rows)} rows\n"
        f"  settlements: {len(settlement_rows)} rows (incl. 1 duplicate row)\n"
        f"  ad_spend:    {len(ad_rows)} rows\n"
        f"  inventory:   {len(inv_rows)} rows"
    )


if __name__ == "__main__":
    main()
