"""Unit tests verifying StockPilot calculation rules, idempotency & validation."""

from __future__ import annotations

import csv
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from processor import process_directory  # noqa: E402


def _write_csv(path: Path, headers: list[str], rows: list[list[object]]) -> None:
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(headers)
        w.writerows(rows)


class TestStockPilotEngine(unittest.TestCase):
    def _build_fixture(self, d: Path, include_duplicates: bool = False, include_bad_rows: bool = False) -> None:
        _write_csv(
            d / "sku_costs.csv",
            ["sku", "product_name", "category", "unit_cogs", "packaging_cost", "mrp"],
            [
                ["SKU-A", "Copper Bottle", "Home", 300, 20, 1200],
                ["SKU-B", "Ceramic Mug", "Home", 450, 50, 700],  # loss maker
                ["SKU-C", "Silk Stole", "Apparel", 500, 20, 1500],  # dead stock
            ],
        )

        orders = [
            # Normal delivered Amazon order
            ["O-1", "2026-12-01", "Amazon", "SKU-A", 1, 1000, 100, "Delivered", "Prepaid", 150, 70, "C1"],
            # Cancelled order (gross=500, disc=50 -> cancellation=450, net=0)
            ["O-2", "2026-12-02", "Amazon", "SKU-A", 1, 500, 50, "Cancelled", "COD", 0, 0, "C2"],
            # Loss-making Ceramic Mug delivered
            ["O-3", "2026-12-03", "Flipkart", "SKU-B", 1, 600, 0, "Delivered", "Prepaid", 90, 140, "C3"],
            # COD RTO order (no customer refund, but forward+reverse+charged fee+unrecoverable COGS loss)
            ["O-4", "2026-12-04", "Flipkart", "SKU-A", 1, 1000, 0, "RTO", "COD", 175, 80, "C4"],
        ]
        if include_duplicates:
            orders.append(list(orders[0]))
        if include_bad_rows:
            orders.append(["O-BAD1", "invalid-date", "Amazon", "SKU-A", 1, 900, 0, "Delivered", "Prepaid", 100, 60, "C5"])
            orders.append(["O-BAD2", "2026-12-05", "Amazon", "SKU-MISSING", 1, 900, 0, "Delivered", "Prepaid", 100, 60, "C6"])
            orders.append(["O-BAD3", "2026-12-05", "Amazon", "SKU-A", 1, 500, 800, "Delivered", "Prepaid", 100, 60, "C7"])

        _write_csv(
            d / "orders.csv",
            ["order_id", "order_date", "channel", "sku", "quantity", "gross_amount", "discount", "order_status", "payment_mode", "expected_fee", "shipping_cost", "customer_id"],
            orders,
        )
        _write_csv(
            d / "returns.csv",
            ["return_id", "order_id", "return_date", "channel", "sku", "quantity", "refund_amount", "return_type", "reverse_shipping_cost", "recoverable", "reason"],
            [
                # COD RTO, unrecoverable
                ["R-1", "O-4", "2026-12-09", "Flipkart", "SKU-A", 1, 0, "RTO", 75, "No", "COD refused"],
            ],
        )
        settlements = [
            # Amazon overcharged fee by ₹60 (expected 150, charged 210)
            ["S-1", "2026-12-06", "Amazon", "O-1", 900, 210, 15, 0, 675, "UTR1"],
            # Flipkart exact match
            ["S-2", "2026-12-07", "Flipkart", "O-3", 600, 90, 9, 0, 501, "UTR2"],
        ]
        if include_duplicates:
            settlements.append(list(settlements[0]))
        _write_csv(
            d / "settlements.csv",
            ["settlement_id", "settlement_date", "channel", "order_id", "gross_collected", "charged_fee", "tax_tcs_tds", "refund_deduction", "net_settled", "bank_utr"],
            settlements,
        )
        _write_csv(
            d / "ad_spend.csv",
            ["date", "channel", "campaign_id", "campaign_name", "ad_spend", "attributed_revenue", "new_customers"],
            [
                ["2026-12-01", "Amazon", "CMP1", "AMZ SP", 200, 900, 2],
            ],
        )
        _write_csv(
            d / "inventory.csv",
            ["snapshot_date", "sku", "location", "on_hand_qty", "reserved_qty", "reorder_level", "lead_time_days"],
            [
                ["2026-12-10", "SKU-A", "Mumbai", 3, 1, 5, 10],   # Stockout Risk
                ["2026-12-10", "SKU-B", "Mumbai", 20, 0, 5, 10],  # Healthy
                ["2026-12-10", "SKU-C", "Mumbai", 15, 0, 5, 10],  # Dead Stock
            ],
        )

    def test_margin_and_rto_calculations(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            self._build_fixture(d)
            res = process_directory(d, d / "out")
            k = res["kpis"]

            # Gross = 1000+500+600+1000 = 3100
            self.assertEqual(k["gross_sales"], 3100.0)
            # Discounts = 100+50+0+0 = 150
            self.assertEqual(k["discounts"], 150.0)
            # Cancellations = 500-50 = 450
            self.assertEqual(k["cancellations"], 450.0)
            # Refunds = 0
            self.assertEqual(k["refunds"], 0.0)
            # Net Sales = 3100 - 150 - 450 - 0 = 2500
            self.assertEqual(k["net_sales"], 2500.0)

            # COGS: O-1 (300) + O-3 (450) + O-4 unrecoverable (300) = 1050
            self.assertEqual(k["cogs"], 1050.0)
            # CM1 = 2500 - 1050 = 1450
            self.assertEqual(k["cm1"], 1450.0)

            # Packaging = 20 + 50 + 20 = 90
            # Forward shipping = 70 + 140 + 80 = 290
            # Reverse shipping = 75
            # Marketplace fees = 210 (settled O-1) + 90 (settled O-3) + 175 (expected O-4) = 475
            self.assertEqual(k["packaging_cost"], 90.0)
            self.assertEqual(k["forward_shipping"], 290.0)
            self.assertEqual(k["reverse_shipping"], 75.0)
            self.assertEqual(k["marketplace_fees"], 475.0)
            self.assertEqual(k["cm2"], 1450.0 - (90.0 + 290.0 + 75.0 + 475.0))
            self.assertEqual(k["cm3"], k["cm2"] - 200.0)

            # RTO/COD loss on O-4 = fwd 80 + rev 75 + fee 175 + unrecoverable COGS 300 = 630
            self.assertEqual(k["rto_cod_loss"], 630.0)

            # Reconciliation: O-1 overcharged by ₹60, O-3 matched
            rs = res["reconciliation"]["summary"]
            self.assertEqual(rs["fee_overcharge_count"], 1)
            self.assertEqual(rs["fee_overcharge_total"], 60.0)
            self.assertEqual(rs["matched_orders_count"], 1)
            self.assertEqual(rs["match_rate_pct"], 50.0)

            # SKU-B must be flagged as negative margin (600 - 450 - 50 - 140 - 90 = -130)
            sku_b = next(s for s in res["skus"] if s["sku"] == "SKU-B")
            self.assertTrue(sku_b["negative_margin"])
            self.assertEqual(sku_b["cm2"], -130.0)

            # Inventory statuses
            inv_map = {i["sku"]: i["status"] for i in res["inventory"]}
            self.assertEqual(inv_map["SKU-A"], "Stockout Risk")
            self.assertEqual(inv_map["SKU-C"], "Dead Stock")

    def test_duplicate_uploads_do_not_double_count(self) -> None:
        with tempfile.TemporaryDirectory() as tmp1, tempfile.TemporaryDirectory() as tmp2:
            d1, d2 = Path(tmp1), Path(tmp2)
            self._build_fixture(d1, include_duplicates=False)
            self._build_fixture(d2, include_duplicates=True)
            r1 = process_directory(d1)
            r2 = process_directory(d2)

            self.assertEqual(r1["kpis"]["net_sales"], r2["kpis"]["net_sales"])
            self.assertEqual(r1["kpis"]["cm3"], r2["kpis"]["cm3"])
            self.assertEqual(r1["kpis"]["bank_settled"], r2["kpis"]["bank_settled"])
            self.assertEqual(r2["pipeline"]["duplicate_rows"], 2)

    def test_invalid_rows_reported_without_silent_loss(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            self._build_fixture(d, include_bad_rows=True)
            out = d / "out"
            res = process_directory(d, out)

            self.assertEqual(res["pipeline"]["rejected_rows"], 3)
            codes = {i["error_code"] for i in res["validation_issues"] if i["severity"] == "error"}
            self.assertEqual(codes, {"INVALID_DATE", "UNMATCHED_SKU", "INCONSISTENT_AMOUNT"})
            self.assertTrue((out / "error_report.csv").exists())

            # Verify summary CSV TOTAL matches dashboard KPIs
            with (out / "summary_report.csv").open("r", encoding="utf-8") as f:
                rows = list(csv.DictReader(f))
            total_row = next(r for r in rows if r["channel"] == "TOTAL")
            self.assertEqual(float(total_row["net_sales"]), res["kpis"]["net_sales"])
            self.assertEqual(float(total_row["cm2"]), res["kpis"]["cm2"])
            self.assertEqual(float(total_row["cm3"]), res["kpis"]["cm3"])


if __name__ == "__main__":
    unittest.main()
