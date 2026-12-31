"""StockPilot Python + Pandas Data Validation, Reconciliation & Analytics Engine.

Implements all 5 core areas and the 6-step working process defined in
docs/data-model-and-metrics.md:
  1. Sales Analytics
  2. Expense & Profit Analytics (CM1 / CM2 / CM3, RTO/COD impact, CAC vs revenue)
  3. Inventory Analytics (available stock, DoC, stockout/slow/dead classification)
  4. Transaction & Reconciliation (expected vs charged fees, bank settlements)
  5. Business Intelligence & AI (diagnostic insights + prioritized actions)

Zero silent data loss: rejected rows and skipped duplicates are written to
error_report.csv and included in the JSON snapshot.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path
from typing import Any

import pandas as pd

SUPPORTED_CHANNELS = {
    "amazon": "Amazon",
    "flipkart": "Flipkart",
    "myntra": "Myntra",
    "shopify": "Shopify",
    "retail excel": "Retail Excel",
    "retail": "Retail Excel",
    "excel": "Retail Excel",
}

ORDER_STATUSES = {
    "delivered": "Delivered",
    "cancelled": "Cancelled",
    "canceled": "Cancelled",
    "returned": "Returned",
    "rto": "RTO",
    "in transit": "In Transit",
}

PAYMENT_MODES = {
    "prepaid": "Prepaid",
    "cod": "COD",
    "upi": "Prepaid",
    "card": "Prepaid",
    "cash": "Prepaid",
}

RETURN_TYPES = {
    "customer return": "Customer Return",
    "rto": "RTO",
}

REQUIRED_COLUMNS: dict[str, list[str]] = {
    "sku_costs": ["sku", "product_name", "category", "unit_cogs", "packaging_cost", "mrp"],
    "orders": [
        "order_id", "order_date", "channel", "sku", "quantity", "gross_amount",
        "discount", "order_status", "payment_mode", "expected_fee", "shipping_cost", "customer_id",
    ],
    "returns": [
        "return_id", "order_id", "return_date", "channel", "sku", "quantity",
        "refund_amount", "return_type", "reverse_shipping_cost", "recoverable", "reason",
    ],
    "settlements": [
        "settlement_id", "settlement_date", "channel", "order_id", "gross_collected",
        "charged_fee", "tax_tcs_tds", "refund_deduction", "net_settled", "bank_utr",
    ],
    "ad_spend": [
        "date", "channel", "campaign_id", "campaign_name", "ad_spend",
        "attributed_revenue", "new_customers",
    ],
    "inventory": [
        "snapshot_date", "sku", "location", "on_hand_qty", "reserved_qty",
        "reorder_level", "lead_time_days",
    ],
}

FEE_TOLERANCE = 5.0
SETTLEMENT_TOLERANCE = 10.0


@dataclass
class ValidationIssue:
    file_type: str
    row_number: int
    severity: str  # "error" | "warning"
    error_code: str
    reason: str
    raw_key: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "file_type": self.file_type,
            "row_number": self.row_number,
            "severity": self.severity,
            "error_code": self.error_code,
            "reason": self.reason,
            "raw_key": self.raw_key,
        }


def _r2(val: Any) -> float:
    if val is None or (isinstance(val, float) and (math.isnan(val) or math.isinf(val))):
        return 0.0
    return round(float(val), 2)


def _clean_str(val: Any) -> str:
    if val is None:
        return ""
    s = str(val).strip()
    return "" if s.lower() == "nan" else s


def _parse_date(raw: str) -> date | None:
    s = _clean_str(raw)
    if not s:
        return None
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d", "%d-%b-%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def _parse_float(raw: str, allow_negative: bool = False) -> float | None:
    s = _clean_str(raw).replace(",", "").replace("₹", "")
    if s == "":
        return None
    try:
        v = float(s)
    except ValueError:
        return None
    if math.isnan(v) or math.isinf(v):
        return None
    if not allow_negative and v < 0:
        return None
    return v


def _parse_int(raw: str, allow_zero: bool = True) -> int | None:
    v = _parse_float(raw, allow_negative=False)
    if v is None:
        return None
    if not float(v).is_integer():
        return None
    iv = int(v)
    if not allow_zero and iv <= 0:
        return None
    return iv


def _read_csv_rows(path: Path) -> tuple[list[str], list[dict[str, str]]]:
    if not path.exists():
        return [], []
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        headers = [h.strip() for h in (reader.fieldnames or [])]
        rows: list[dict[str, str]] = []
        for raw_row in reader:
            cleaned = {(k.strip() if k else ""): _clean_str(v) for k, v in raw_row.items()}
            if any(cleaned.values()):
                rows.append(cleaned)
        return headers, rows


def _check_missing_columns(file_type: str, headers: list[str], issues: list[ValidationIssue]) -> list[str]:
    required = REQUIRED_COLUMNS[file_type]
    missing = [c for c in required if c not in headers]
    if missing:
        issues.append(
            ValidationIssue(
                file_type=file_type,
                row_number=1,
                severity="error",
                error_code="MISSING_COLUMN",
                reason=f"Missing required column(s): {', '.join(missing)}",
                raw_key="HEADER",
            )
        )
    return missing


def validate_sku_costs(path: Path, issues: list[ValidationIssue]) -> tuple[pd.DataFrame, dict[str, int]]:
    headers, rows = _read_csv_rows(path)
    stats = {"total": len(rows), "valid": 0, "rejected": 0, "duplicates": 0}
    if not rows and not headers:
        return pd.DataFrame(columns=REQUIRED_COLUMNS["sku_costs"]), stats
    if _check_missing_columns("sku_costs", headers, issues):
        stats["rejected"] = len(rows)
        return pd.DataFrame(columns=REQUIRED_COLUMNS["sku_costs"]), stats

    valid: list[dict[str, Any]] = []
    seen: set[str] = set()
    for idx, row in enumerate(rows, start=2):
        sku = row.get("sku", "").upper()
        name = row.get("product_name", "")
        cat = row.get("category", "")
        if not sku or not name or not cat:
            issues.append(ValidationIssue("sku_costs", idx, "error", "MISSING_REQUIRED", "sku, product_name, or category is empty", sku or f"row-{idx}"))
            stats["rejected"] += 1
            continue
        if sku in seen:
            issues.append(ValidationIssue("sku_costs", idx, "warning", "DUPLICATE_ROW", f"Duplicate SKU '{sku}' skipped", sku))
            stats["duplicates"] += 1
            continue
        unit_cogs = _parse_float(row.get("unit_cogs", ""))
        pkg = _parse_float(row.get("packaging_cost", ""))
        mrp = _parse_float(row.get("mrp", ""))
        if unit_cogs is None or pkg is None or mrp is None:
            issues.append(ValidationIssue("sku_costs", idx, "error", "INVALID_NUMBER", "unit_cogs, packaging_cost, and mrp must be non-negative numbers", sku))
            stats["rejected"] += 1
            continue
        seen.add(sku)
        valid.append({
            "sku": sku,
            "product_name": name,
            "category": cat,
            "unit_cogs": unit_cogs,
            "packaging_cost": pkg,
            "mrp": mrp,
        })
    stats["valid"] = len(valid)
    return pd.DataFrame(valid), stats


def validate_orders(path: Path, known_skus: set[str], issues: list[ValidationIssue]) -> tuple[pd.DataFrame, dict[str, int]]:
    headers, rows = _read_csv_rows(path)
    stats = {"total": len(rows), "valid": 0, "rejected": 0, "duplicates": 0}
    if not rows and not headers:
        return pd.DataFrame(columns=REQUIRED_COLUMNS["orders"]), stats
    if _check_missing_columns("orders", headers, issues):
        stats["rejected"] = len(rows)
        return pd.DataFrame(columns=REQUIRED_COLUMNS["orders"]), stats

    valid: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    for idx, row in enumerate(rows, start=2):
        order_id = row.get("order_id", "")
        sku = row.get("sku", "").upper()
        key_label = f"{order_id}|{sku}" if (order_id or sku) else f"row-{idx}"

        missing = [c for c in REQUIRED_COLUMNS["orders"] if row.get(c, "") == ""]
        if missing:
            issues.append(ValidationIssue("orders", idx, "error", "MISSING_REQUIRED", f"Empty required field(s): {', '.join(missing)}", key_label))
            stats["rejected"] += 1
            continue

        order_date = _parse_date(row["order_date"])
        if order_date is None:
            issues.append(ValidationIssue("orders", idx, "error", "INVALID_DATE", f"Unparseable order_date '{row['order_date']}'", key_label))
            stats["rejected"] += 1
            continue

        channel = SUPPORTED_CHANNELS.get(row["channel"].lower())
        if not channel:
            issues.append(ValidationIssue("orders", idx, "error", "UNKNOWN_CHANNEL", f"Unrecognized channel '{row['channel']}'", key_label))
            stats["rejected"] += 1
            continue

        status = ORDER_STATUSES.get(row["order_status"].lower())
        if not status:
            issues.append(ValidationIssue("orders", idx, "error", "INVALID_ENUM", f"Unrecognized order_status '{row['order_status']}'", key_label))
            stats["rejected"] += 1
            continue

        pmode = PAYMENT_MODES.get(row["payment_mode"].lower())
        if not pmode:
            issues.append(ValidationIssue("orders", idx, "error", "INVALID_ENUM", f"Unrecognized payment_mode '{row['payment_mode']}'", key_label))
            stats["rejected"] += 1
            continue

        if known_skus and sku not in known_skus:
            issues.append(ValidationIssue("orders", idx, "error", "UNMATCHED_SKU", f"SKU '{sku}' not found in sku_costs.csv", key_label))
            stats["rejected"] += 1
            continue

        dedup_key = (order_id, sku)
        if dedup_key in seen:
            issues.append(ValidationIssue("orders", idx, "warning", "DUPLICATE_ROW", f"Duplicate order line ({order_id}, {sku}) skipped", key_label))
            stats["duplicates"] += 1
            continue

        qty = _parse_int(row["quantity"], allow_zero=False)
        gross = _parse_float(row["gross_amount"])
        disc = _parse_float(row["discount"])
        exp_fee = _parse_float(row["expected_fee"])
        ship = _parse_float(row["shipping_cost"])
        if qty is None or gross is None or disc is None or exp_fee is None or ship is None:
            issues.append(ValidationIssue("orders", idx, "error", "INVALID_NUMBER", "Numeric field invalid or negative", key_label))
            stats["rejected"] += 1
            continue

        if disc > gross or (status != "Cancelled" and gross <= 0):
            issues.append(ValidationIssue("orders", idx, "error", "INCONSISTENT_AMOUNT", f"discount ({disc}) > gross_amount ({gross}) or zero gross on active order", key_label))
            stats["rejected"] += 1
            continue

        seen.add(dedup_key)
        valid.append({
            "order_id": order_id,
            "order_date": order_date.isoformat(),
            "channel": channel,
            "sku": sku,
            "quantity": qty,
            "gross_amount": gross,
            "discount": disc,
            "order_status": status,
            "payment_mode": pmode,
            "expected_fee": exp_fee,
            "shipping_cost": ship,
            "customer_id": row["customer_id"],
        })
    stats["valid"] = len(valid)
    return pd.DataFrame(valid), stats


def validate_returns(path: Path, known_skus: set[str], issues: list[ValidationIssue]) -> tuple[pd.DataFrame, dict[str, int]]:
    headers, rows = _read_csv_rows(path)
    stats = {"total": len(rows), "valid": 0, "rejected": 0, "duplicates": 0}
    if not rows and not headers:
        return pd.DataFrame(columns=REQUIRED_COLUMNS["returns"]), stats
    if _check_missing_columns("returns", headers, issues):
        stats["rejected"] = len(rows)
        return pd.DataFrame(columns=REQUIRED_COLUMNS["returns"]), stats

    valid: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str]] = set()
    for idx, row in enumerate(rows, start=2):
        rid = row.get("return_id", "")
        oid = row.get("order_id", "")
        sku = row.get("sku", "").upper()
        key_label = f"{rid}|{oid}|{sku}"
        missing = [c for c in REQUIRED_COLUMNS["returns"] if c != "reason" and row.get(c, "") == ""]
        if missing:
            issues.append(ValidationIssue("returns", idx, "error", "MISSING_REQUIRED", f"Empty required field(s): {', '.join(missing)}", key_label))
            stats["rejected"] += 1
            continue
        rdate = _parse_date(row["return_date"])
        if rdate is None:
            issues.append(ValidationIssue("returns", idx, "error", "INVALID_DATE", f"Unparseable return_date '{row['return_date']}'", key_label))
            stats["rejected"] += 1
            continue
        channel = SUPPORTED_CHANNELS.get(row["channel"].lower())
        rtype = RETURN_TYPES.get(row["return_type"].lower())
        if not channel or not rtype:
            issues.append(ValidationIssue("returns", idx, "error", "INVALID_ENUM", "Invalid channel or return_type", key_label))
            stats["rejected"] += 1
            continue
        if known_skus and sku not in known_skus:
            issues.append(ValidationIssue("returns", idx, "error", "UNMATCHED_SKU", f"SKU '{sku}' not found in sku_costs.csv", key_label))
            stats["rejected"] += 1
            continue
        dedup_key = (rid, oid, sku)
        if dedup_key in seen:
            issues.append(ValidationIssue("returns", idx, "warning", "DUPLICATE_ROW", f"Duplicate return ({rid}, {oid}, {sku}) skipped", key_label))
            stats["duplicates"] += 1
            continue
        qty = _parse_int(row["quantity"], allow_zero=False)
        refund = _parse_float(row["refund_amount"])
        rev_ship = _parse_float(row["reverse_shipping_cost"])
        if qty is None or refund is None or rev_ship is None:
            issues.append(ValidationIssue("returns", idx, "error", "INVALID_NUMBER", "Invalid numeric value in returns row", key_label))
            stats["rejected"] += 1
            continue
        rec_raw = row["recoverable"].lower()
        recoverable = rec_raw in ("yes", "true", "1", "y")
        seen.add(dedup_key)
        valid.append({
            "return_id": rid,
            "order_id": oid,
            "return_date": rdate.isoformat(),
            "channel": channel,
            "sku": sku,
            "quantity": qty,
            "refund_amount": refund,
            "return_type": rtype,
            "reverse_shipping_cost": rev_ship,
            "recoverable": recoverable,
            "reason": row.get("reason", "Unspecified"),
        })
    stats["valid"] = len(valid)
    return pd.DataFrame(valid), stats


def validate_settlements(path: Path, issues: list[ValidationIssue]) -> tuple[pd.DataFrame, dict[str, int]]:
    headers, rows = _read_csv_rows(path)
    stats = {"total": len(rows), "valid": 0, "rejected": 0, "duplicates": 0}
    if not rows and not headers:
        return pd.DataFrame(columns=REQUIRED_COLUMNS["settlements"]), stats
    if _check_missing_columns("settlements", headers, issues):
        stats["rejected"] = len(rows)
        return pd.DataFrame(columns=REQUIRED_COLUMNS["settlements"]), stats

    valid: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    for idx, row in enumerate(rows, start=2):
        sid = row.get("settlement_id", "")
        oid = row.get("order_id", "")
        key_label = f"{sid}|{oid}"
        missing = [c for c in REQUIRED_COLUMNS["settlements"] if c != "bank_utr" and row.get(c, "") == ""]
        if missing:
            issues.append(ValidationIssue("settlements", idx, "error", "MISSING_REQUIRED", f"Empty required field(s): {', '.join(missing)}", key_label))
            stats["rejected"] += 1
            continue
        sdate = _parse_date(row["settlement_date"])
        if sdate is None:
            issues.append(ValidationIssue("settlements", idx, "error", "INVALID_DATE", f"Unparseable settlement_date '{row['settlement_date']}'", key_label))
            stats["rejected"] += 1
            continue
        channel = SUPPORTED_CHANNELS.get(row["channel"].lower())
        if not channel:
            issues.append(ValidationIssue("settlements", idx, "error", "UNKNOWN_CHANNEL", f"Unrecognized channel '{row['channel']}'", key_label))
            stats["rejected"] += 1
            continue
        dedup_key = (sid, oid)
        if dedup_key in seen:
            issues.append(ValidationIssue("settlements", idx, "warning", "DUPLICATE_ROW", f"Duplicate settlement ({sid}, {oid}) skipped", key_label))
            stats["duplicates"] += 1
            continue
        gross_col = _parse_float(row["gross_collected"])
        charged = _parse_float(row["charged_fee"])
        tax = _parse_float(row["tax_tcs_tds"])
        refund_ded = _parse_float(row["refund_deduction"])
        net_settled = _parse_float(row["net_settled"], allow_negative=True)
        if None in (gross_col, charged, tax, refund_ded, net_settled):
            issues.append(ValidationIssue("settlements", idx, "error", "INVALID_NUMBER", "Invalid numeric value in settlements row", key_label))
            stats["rejected"] += 1
            continue
        seen.add(dedup_key)
        valid.append({
            "settlement_id": sid,
            "settlement_date": sdate.isoformat(),
            "channel": channel,
            "order_id": oid,
            "gross_collected": gross_col,
            "charged_fee": charged,
            "tax_tcs_tds": tax,
            "refund_deduction": refund_ded,
            "net_settled": net_settled,
            "bank_utr": row.get("bank_utr", ""),
        })
    stats["valid"] = len(valid)
    return pd.DataFrame(valid), stats


def validate_ad_spend(path: Path, issues: list[ValidationIssue]) -> tuple[pd.DataFrame, dict[str, int]]:
    headers, rows = _read_csv_rows(path)
    stats = {"total": len(rows), "valid": 0, "rejected": 0, "duplicates": 0}
    if not rows and not headers:
        return pd.DataFrame(columns=REQUIRED_COLUMNS["ad_spend"]), stats
    if _check_missing_columns("ad_spend", headers, issues):
        stats["rejected"] = len(rows)
        return pd.DataFrame(columns=REQUIRED_COLUMNS["ad_spend"]), stats

    valid: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str]] = set()
    for idx, row in enumerate(rows, start=2):
        dt = _parse_date(row.get("date", ""))
        channel = SUPPORTED_CHANNELS.get(row.get("channel", "").lower())
        cid = row.get("campaign_id", "")
        key_label = f"{row.get('date', '')}|{channel or row.get('channel', '')}|{cid}"
        if dt is None or not channel or not cid:
            issues.append(ValidationIssue("ad_spend", idx, "error", "MISSING_REQUIRED", "Invalid date, channel, or campaign_id", key_label))
            stats["rejected"] += 1
            continue
        dedup_key = (dt.isoformat(), channel, cid)
        if dedup_key in seen:
            issues.append(ValidationIssue("ad_spend", idx, "warning", "DUPLICATE_ROW", f"Duplicate ad spend row {key_label} skipped", key_label))
            stats["duplicates"] += 1
            continue
        spend = _parse_float(row.get("ad_spend", ""))
        attr_rev = _parse_float(row.get("attributed_revenue", "0"))
        nc = _parse_int(row.get("new_customers", "0"), allow_zero=True)
        if spend is None or attr_rev is None or nc is None:
            issues.append(ValidationIssue("ad_spend", idx, "error", "INVALID_NUMBER", "Invalid numeric value in ad_spend row", key_label))
            stats["rejected"] += 1
            continue
        seen.add(dedup_key)
        valid.append({
            "date": dt.isoformat(),
            "channel": channel,
            "campaign_id": cid,
            "campaign_name": row.get("campaign_name", cid),
            "ad_spend": spend,
            "attributed_revenue": attr_rev,
            "new_customers": nc,
        })
    stats["valid"] = len(valid)
    return pd.DataFrame(valid), stats


def validate_inventory(path: Path, known_skus: set[str], issues: list[ValidationIssue]) -> tuple[pd.DataFrame, dict[str, int]]:
    headers, rows = _read_csv_rows(path)
    stats = {"total": len(rows), "valid": 0, "rejected": 0, "duplicates": 0}
    if not rows and not headers:
        return pd.DataFrame(columns=REQUIRED_COLUMNS["inventory"]), stats
    if _check_missing_columns("inventory", headers, issues):
        stats["rejected"] = len(rows)
        return pd.DataFrame(columns=REQUIRED_COLUMNS["inventory"]), stats

    valid: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str]] = set()
    for idx, row in enumerate(rows, start=2):
        dt = _parse_date(row.get("snapshot_date", ""))
        sku = row.get("sku", "").upper()
        loc = row.get("location", "")
        key_label = f"{row.get('snapshot_date', '')}|{sku}|{loc}"
        if dt is None or not sku or not loc:
            issues.append(ValidationIssue("inventory", idx, "error", "MISSING_REQUIRED", "Invalid snapshot_date, sku, or location", key_label))
            stats["rejected"] += 1
            continue
        if known_skus and sku not in known_skus:
            issues.append(ValidationIssue("inventory", idx, "error", "UNMATCHED_SKU", f"SKU '{sku}' not found in sku_costs.csv", key_label))
            stats["rejected"] += 1
            continue
        dedup_key = (dt.isoformat(), sku, loc)
        if dedup_key in seen:
            issues.append(ValidationIssue("inventory", idx, "warning", "DUPLICATE_ROW", f"Duplicate inventory snapshot {key_label} skipped", key_label))
            stats["duplicates"] += 1
            continue
        on_hand = _parse_int(row.get("on_hand_qty", ""))
        reserved = _parse_int(row.get("reserved_qty", ""))
        reorder = _parse_int(row.get("reorder_level", ""))
        lead = _parse_int(row.get("lead_time_days", ""))
        if None in (on_hand, reserved, reorder, lead):
            issues.append(ValidationIssue("inventory", idx, "error", "INVALID_NUMBER", "Inventory quantities and lead_time_days must be non-negative integers", key_label))
            stats["rejected"] += 1
            continue
        seen.add(dedup_key)
        valid.append({
            "snapshot_date": dt.isoformat(),
            "sku": sku,
            "location": loc,
            "on_hand_qty": on_hand,
            "reserved_qty": reserved,
            "reorder_level": reorder,
            "lead_time_days": lead,
        })
    stats["valid"] = len(valid)
    return pd.DataFrame(valid), stats


def _fmt_inr(val: float) -> str:
    """Format INR using Indian lakh/crore grouping with sign before ₹ (e.g. -₹1,23,456)."""
    sign = "-" if val < 0 else ""
    n = int(round(abs(float(val))))
    s = str(n)
    if len(s) <= 3:
        grouped = s
    else:
        last3 = s[-3:]
        rest = s[:-3]
        parts = []
        while len(rest) > 2:
            parts.insert(0, rest[-2:])
            rest = rest[:-2]
        if rest:
            parts.insert(0, rest)
        grouped = ",".join(parts) + "," + last3
    return f"{sign}₹{grouped}"


def _generate_insights(
    kpis: dict[str, Any],
    skus: list[dict[str, Any]],
    channels: list[dict[str, Any]],
    inventory_items: list[dict[str, Any]],
    recon_summary: dict[str, Any],
) -> list[dict[str, Any]]:
    insights: list[dict[str, Any]] = []
    idx = 1

    def add(severity: str, category: str, title: str, what: str, why: str, action: str, impact: float) -> None:
        nonlocal idx
        insights.append({
            "id": f"INS-{idx:03d}",
            "severity": severity,
            "category": category,
            "title": title,
            "what_happened": what,
            "why": why,
            "action": action,
            "impact_inr": _r2(impact),
        })
        idx += 1

    # 1. Negative-margin SKUs
    neg_skus = [s for s in skus if s["cm2"] < 0]
    for s in sorted(neg_skus, key=lambda x: x["cm2"])[:4]:
        loss = abs(s["cm2"])
        add(
            "critical",
            "profitability",
            f"Negative CM2 margin on {s['product_name']}",
            f"{s['sku']} generated {_fmt_inr(s['net_sales'])} net sales but lost {_fmt_inr(loss)} after COGS, shipping & fees ({s['cm2_pct']:.1f}% CM2).",
            f"High COGS ({_fmt_inr(s['unit_cogs'])}), bulky/protective shipping, packaging & returns are wiping out gross margin.",
            f"Increase selling price by 15–20%, renegotiate courier slab, or pause paid ads on {s['sku']} immediately.",
            loss,
        )

    # 2. Marketplace fee overcharges
    if recon_summary["fee_overcharge_total"] > 100:
        over_ch = max(
            [c for c in channels if c["fee_variance"] > 0],
            key=lambda c: c["fee_variance"],
            default=None,
        )
        ch_hint = f" Highest on {over_ch['channel']} ({_fmt_inr(over_ch['fee_variance'])})." if over_ch else ""
        add(
            "critical",
            "reconciliation",
            f"{_fmt_inr(recon_summary['fee_overcharge_total'])} in marketplace fee overcharges",
            f"{recon_summary['fee_overcharge_count']} settled orders were charged above expected rate cards.{ch_hint}",
            "Weight-slab disputes, closing-fee mismatches, or unwaived commission deductions during settlement cycles.",
            "Export the Discrepancy CSV from Reconciliation and raise seller-support claim tickets within the 30-day window.",
            recon_summary["fee_overcharge_total"],
        )

    # 3. High RTO / COD leakage
    high_rto_channels = [c for c in channels if c["rto_rate_pct"] >= 15.0 and c["rto_cod_loss"] > 500]
    if high_rto_channels:
        worst = max(high_rto_channels, key=lambda c: c["rto_cod_loss"])
        add(
            "warning",
            "rto",
            f"High RTO rate ({worst['rto_rate_pct']:.1f}%) draining {worst['channel']} profits",
            f"COD returns & RTO cost {_fmt_inr(kpis['rto_cod_loss'])} overall; {worst['channel']} alone contributed {_fmt_inr(worst['rto_cod_loss'])} in leakage.",
            "Unverified COD orders and doorstep refusals incur both forward and reverse logistics fees plus damaged stock.",
            f"Enable OTP/WhatsApp COD confirmation on {worst['channel']} orders above ₹999 and offer ₹50 prepaid discount.",
            worst["rto_cod_loss"],
        )

    # 4. Inefficient ad spend
    for c in channels:
        if c["ad_spend"] > 0 and (c["roas"] < 2.0 or c["cm3"] < 0):
            gap = max(abs(c["cm3"]), c["ad_spend"] * 0.35)
            title = (
                f"Low ROAS ({c['roas']:.2f}x) on {c['channel']} ads"
                if c["roas"] < 2.0
                else f"Negative CM3 ({_fmt_inr(c['cm3'])}) on {c['channel']} after ad spend"
            )
            add(
                "warning",
                "marketing",
                title,
                f"Spent {_fmt_inr(c['ad_spend'])} to generate {_fmt_inr(c['attributed_revenue'])} attributed revenue ({c['roas']:.2f}x ROAS, CM3: {_fmt_inr(c['cm3'])}).",
                "Acquisition cost per new customer is outpacing the channel's contribution margin after returns & fees.",
                f"Shift 30–40% of budget from low-intent campaigns to top CM2 SKUs or better-converting channels.",
                gap,
            )

    # 5. Stockout risk
    stockout_items = [i for i in inventory_items if i["status"] in ("Stockout Risk", "Low Stock")]
    for i in sorted(stockout_items, key=lambda x: x["days_of_cover"] if x["days_of_cover"] is not None else 999)[:3]:
        est_lost = i["daily_velocity"] * i["avg_selling_price"] * max(1, i["lead_time_days"] - (i["days_of_cover"] or 0))
        add(
            "critical" if i["status"] == "Stockout Risk" else "warning",
            "inventory",
            f"{i['status']}: {i['product_name']} ({i['available_qty']} units left)",
            f"At {i['daily_velocity']:.1f} units/day velocity, stock covers only {i['days_of_cover']:.1f} days vs {i['lead_time_days']}-day lead time.",
            "Demand outpaced safety stock before replenishment order placement.",
            f"Place PO for {i['suggested_reorder_qty']} units at {i['location']} immediately to protect revenue.",
            max(est_lost, i["available_qty"] * i["unit_cogs"]),
        )

    # 6. Dead & slow-moving stock capital
    dead_slow = [i for i in inventory_items if i["status"] in ("Dead Stock", "Slow Moving")]
    locked_capital = sum(i["inventory_value"] for i in dead_slow)
    if locked_capital > 0:
        names = ", ".join(i["sku"] for i in dead_slow[:3])
        add(
            "info",
            "inventory",
            f"{_fmt_inr(locked_capital)} working capital locked in slow/dead stock",
            f"{len(dead_slow)} SKU(s) ({names}) are sitting idle or have >90 days of cover.",
            "Weak sell-through without promotional push or seasonal mismatch tied up warehouse capital.",
            "Run bundle offers with top sellers or a 20–25% clearance flash sale to free cash within 30 days.",
            locked_capital * 0.25,
        )

    # 7. Pending settlements
    if recon_summary["pending_orders_count"] > 0:
        add(
            "info",
            "reconciliation",
            f"{recon_summary['pending_orders_count']} delivered orders awaiting bank settlement",
            f"Estimated {_fmt_inr(recon_summary['pending_amount_estimate'])} is overdue (>7 days since delivery without UTR).",
            "Delayed marketplace disbursement cycle, payout hold, or missing settlement file upload.",
            "Verify seller-portal payout holds and upload the latest settlement sheet for pending order IDs.",
            recon_summary["pending_amount_estimate"],
        )

    insights.sort(key=lambda x: ({"critical": 0, "warning": 1, "info": 2}[x["severity"]], -x["impact_inr"]))
    return insights


def process_directory(data_dir: Path, output_dir: Path | None = None) -> dict[str, Any]:
    issues: list[ValidationIssue] = []

    sku_df, sku_stats = validate_sku_costs(data_dir / "sku_costs.csv", issues)
    known_skus = set(sku_df["sku"].tolist()) if not sku_df.empty else set()

    orders_df, order_stats = validate_orders(data_dir / "orders.csv", known_skus, issues)
    returns_df, return_stats = validate_returns(data_dir / "returns.csv", known_skus, issues)
    settlements_df, settlement_stats = validate_settlements(data_dir / "settlements.csv", issues)
    ad_df, ad_stats = validate_ad_spend(data_dir / "ad_spend.csv", issues)
    inv_df, inv_stats = validate_inventory(data_dir / "inventory.csv", known_skus, issues)

    file_stats = {
        "sku_costs": sku_stats,
        "orders": order_stats,
        "returns": return_stats,
        "settlements": settlement_stats,
        "ad_spend": ad_stats,
        "inventory": inv_stats,
    }

    total_rows = sum(s["total"] for s in file_stats.values())
    total_valid = sum(s["valid"] for s in file_stats.values())
    total_rejected = sum(s["rejected"] for s in file_stats.values())
    total_dups = sum(s["duplicates"] for s in file_stats.values())

    if orders_df.empty or sku_df.empty:
        result = {
            "meta": {
                "generated_at": datetime.now().isoformat(timespec="seconds"),
                "period_start": "",
                "period_end": "",
                "window_days": 0,
                "currency": "INR",
            },
            "pipeline": {
                "files": file_stats,
                "total_rows": total_rows,
                "valid_rows": total_valid,
                "rejected_rows": total_rejected,
                "duplicate_rows": total_dups,
                "error_count": len([i for i in issues if i.severity == "error"]),
                "warning_count": len([i for i in issues if i.severity == "warning"]),
            },
            "validation_issues": [i.to_dict() for i in issues],
            "kpis": {},
            "daily_trend": [],
            "channels": [],
            "skus": [],
            "inventory": [],
            "reconciliation": {"summary": {}, "discrepancies": []},
            "returns_by_reason": [],
            "insights": [],
        }
        if output_dir:
            _write_outputs(output_dir, result, issues)
        return result

    # Determine window dates
    order_dates = pd.to_datetime(orders_df["order_date"])
    period_start = order_dates.min().date()
    period_end = order_dates.max().date()
    window_days = max(1, (period_end - period_start).days + 1)

    # Enrich orders with SKU cost data
    orders = orders_df.merge(
        sku_df[["sku", "product_name", "category", "unit_cogs", "packaging_cost", "mrp"]],
        on="sku",
        how="left",
    )
    orders["is_cancelled"] = orders["order_status"] == "Cancelled"
    orders["is_rto"] = orders["order_status"] == "RTO"
    orders["net_before_returns"] = (orders["gross_amount"] - orders["discount"]).where(~orders["is_cancelled"], 0.0)
    orders["cancellation_value"] = (orders["gross_amount"] - orders["discount"]).where(orders["is_cancelled"], 0.0)
    orders["shipped_qty"] = orders["quantity"].where(~orders["is_cancelled"], 0)
    orders["packaging_total"] = orders["packaging_cost"] * orders["shipped_qty"]

    # Map order-level settlement charged fee if available (otherwise expected_fee)
    if not settlements_df.empty:
        settle_by_order = settlements_df.groupby("order_id", as_index=False).agg(
            gross_collected=("gross_collected", "sum"),
            charged_fee=("charged_fee", "sum"),
            tax_tcs_tds=("tax_tcs_tds", "sum"),
            refund_deduction=("refund_deduction", "sum"),
            net_settled=("net_settled", "sum"),
            settlement_date=("settlement_date", "max"),
            settlement_id=("settlement_id", "first"),
            bank_utr=("bank_utr", "first"),
        )
    else:
        settle_by_order = pd.DataFrame(
            columns=["order_id", "gross_collected", "charged_fee", "tax_tcs_tds", "refund_deduction", "net_settled", "settlement_date", "settlement_id", "bank_utr"]
        )

    # Count lines per order to allocate order-level settlement fees fairly if multi-SKU
    line_counts = orders.groupby("order_id")["sku"].transform("count")
    orders = orders.merge(
        settle_by_order[["order_id", "charged_fee", "net_settled", "tax_tcs_tds", "settlement_date", "bank_utr"]],
        on="order_id",
        how="left",
    )
    orders["has_settlement"] = orders["charged_fee"].notna()
    orders["effective_fee"] = orders["charged_fee"].div(line_counts).where(orders["has_settlement"], orders["expected_fee"])

    # Aggregate returns per (order_id, sku)
    if not returns_df.empty:
        ret_enriched = returns_df.merge(sku_df[["sku", "unit_cogs"]], on="sku", how="left")
        ret_enriched["recoverable_qty"] = ret_enriched["quantity"].where(ret_enriched["recoverable"], 0)
        ret_enriched["unrecoverable_qty"] = ret_enriched["quantity"].where(~ret_enriched["recoverable"], 0)
        ret_enriched["unrecoverable_cogs"] = ret_enriched["unrecoverable_qty"] * ret_enriched["unit_cogs"]
        ret_enriched["is_rto_ret"] = ret_enriched["return_type"] == "RTO"

        ret_by_line = ret_enriched.groupby(["order_id", "sku"], as_index=False).agg(
            returned_qty=("quantity", "sum"),
            recoverable_qty=("recoverable_qty", "sum"),
            unrecoverable_cogs=("unrecoverable_cogs", "sum"),
            refund_amount=("refund_amount", "sum"),
            reverse_shipping_cost=("reverse_shipping_cost", "sum"),
        )
        ret_by_order = ret_enriched.groupby("order_id", as_index=False)["refund_amount"].sum().rename(columns={"refund_amount": "order_refund_total"})
    else:
        ret_enriched = pd.DataFrame()
        ret_by_line = pd.DataFrame(columns=["order_id", "sku", "returned_qty", "recoverable_qty", "unrecoverable_cogs", "refund_amount", "reverse_shipping_cost"])
        ret_by_order = pd.DataFrame(columns=["order_id", "order_refund_total"])

    orders = orders.merge(ret_by_line, on=["order_id", "sku"], how="left")
    for col in ["returned_qty", "recoverable_qty", "unrecoverable_cogs", "refund_amount", "reverse_shipping_cost"]:
        orders[col] = orders[col].fillna(0.0)

    # Consistent per-line metrics (sum exactly to global KPIs!)
    orders["net_sales"] = orders["gross_amount"] - orders["discount"] - orders["cancellation_value"] - orders["refund_amount"]
    orders["net_kept_qty"] = (orders["shipped_qty"] - orders["recoverable_qty"]).clip(lower=0)
    orders["cogs_total"] = orders["net_kept_qty"] * orders["unit_cogs"]
    orders["cm1"] = orders["net_sales"] - orders["cogs_total"]
    orders["fulfilment_and_fees"] = (
        orders["packaging_total"]
        + orders["shipping_cost"]
        + orders["reverse_shipping_cost"]
        + orders["effective_fee"]
    )
    orders["cm2"] = orders["cm1"] - orders["fulfilment_and_fees"]
    orders["rto_cod_loss"] = (
        orders["shipping_cost"]
        + orders["reverse_shipping_cost"]
        + orders["effective_fee"]
        + orders["unrecoverable_cogs"]
    ).where(orders["is_rto"], 0.0)

    # Ad spend aggregation by channel
    if not ad_df.empty:
        ad_by_channel = ad_df.groupby("channel", as_index=False).agg(
            ad_spend=("ad_spend", "sum"),
            attributed_revenue=("attributed_revenue", "sum"),
            new_customers=("new_customers", "sum"),
        )
        ad_by_day = ad_df.groupby("date", as_index=False).agg(ad_spend=("ad_spend", "sum")).rename(columns={"date": "order_date"})
    else:
        ad_by_channel = pd.DataFrame(columns=["channel", "ad_spend", "attributed_revenue", "new_customers"])
        ad_by_day = pd.DataFrame(columns=["order_date", "ad_spend"])

    # Reconciliation per order
    discrepancies: list[dict[str, Any]] = []
    matched_count = 0
    overcharge_count = 0
    under_settled_count = 0
    over_settled_count = 0
    fee_variance_total = 0.0
    fee_overcharge_total = 0.0
    expected_fee_settled = 0.0
    charged_fee_settled = 0.0
    total_bank_settled = 0.0
    total_tcs_tds = 0.0
    total_refund_deducted = 0.0

    order_summary = orders.groupby("order_id", as_index=False).agg(
        order_date=("order_date", "first"),
        channel=("channel", "first"),
        order_status=("order_status", "first"),
        payment_mode=("payment_mode", "first"),
        gross_after_disc=("net_before_returns", "sum"),
        expected_fee=("expected_fee", "sum"),
        sku_list=("sku", lambda s: ", ".join(sorted(set(s)))),
    ).merge(ret_by_order, on="order_id", how="left")
    order_summary["order_refund_total"] = order_summary["order_refund_total"].fillna(0.0)

    recon_df = order_summary.merge(settle_by_order, on="order_id", how="left")
    pending_orders_count = 0
    pending_amount_est = 0.0
    channel_fee_variance: dict[str, float] = {}

    for row in recon_df.itertuples(index=False):
        if pd.notna(row.settlement_id):
            is_cod_rto = row.order_status == "RTO" and row.payment_mode == "COD"
            exp_fee_cmp = round(row.expected_fee * 0.35, 2) if is_cod_rto else float(row.expected_fee)
            fee_var = float(row.charged_fee) - exp_fee_cmp
            expected_net = float(row.gross_collected) - exp_fee_cmp - float(row.tax_tcs_tds) - float(row.refund_deduction)
            settle_var = float(row.net_settled) - expected_net

            expected_fee_settled += exp_fee_cmp
            charged_fee_settled += float(row.charged_fee)
            fee_variance_total += fee_var
            total_bank_settled += float(row.net_settled)
            total_tcs_tds += float(row.tax_tcs_tds)
            total_refund_deducted += float(row.refund_deduction)
            channel_fee_variance[row.channel] = channel_fee_variance.get(row.channel, 0.0) + fee_var

            if fee_var > FEE_TOLERANCE:
                status = "Fee Overcharge"
                overcharge_count += 1
                fee_overcharge_total += fee_var
            elif settle_var < -SETTLEMENT_TOLERANCE:
                status = "Under-settled"
                under_settled_count += 1
            elif settle_var > SETTLEMENT_TOLERANCE:
                status = "Over-settled"
                over_settled_count += 1
            else:
                status = "Matched"
                matched_count += 1

            if status != "Matched":
                discrepancies.append({
                    "order_id": row.order_id,
                    "order_date": row.order_date,
                    "settlement_date": row.settlement_date,
                    "channel": row.channel,
                    "sku": row.sku_list,
                    "payment_mode": row.payment_mode,
                    "order_status": row.order_status,
                    "expected_fee": _r2(exp_fee_cmp),
                    "charged_fee": _r2(row.charged_fee),
                    "fee_variance": _r2(fee_var),
                    "expected_net": _r2(expected_net),
                    "net_settled": _r2(row.net_settled),
                    "settlement_variance": _r2(settle_var),
                    "bank_utr": row.bank_utr,
                    "status": status,
                })
        else:
            if row.order_status == "Delivered":
                days_since = (period_end - date.fromisoformat(row.order_date)).days
                if days_since >= 7:
                    pending_orders_count += 1
                    est = float(row.gross_after_disc) - float(row.expected_fee)
                    pending_amount_est += max(0.0, est)
                    discrepancies.append({
                        "order_id": row.order_id,
                        "order_date": row.order_date,
                        "settlement_date": "",
                        "channel": row.channel,
                        "sku": row.sku_list,
                        "payment_mode": row.payment_mode,
                        "order_status": row.order_status,
                        "expected_fee": _r2(row.expected_fee),
                        "charged_fee": 0.0,
                        "fee_variance": 0.0,
                        "expected_net": _r2(est),
                        "net_settled": 0.0,
                        "settlement_variance": _r2(-est),
                        "bank_utr": "",
                        "status": "Pending Settlement",
                    })

    settled_total_count = matched_count + overcharge_count + under_settled_count + over_settled_count
    match_rate_pct = (matched_count / settled_total_count * 100.0) if settled_total_count else 100.0
    discrepancies.sort(key=lambda d: ({"Fee Overcharge": 0, "Under-settled": 1, "Pending Settlement": 2, "Over-settled": 3}.get(d["status"], 9), -abs(d["settlement_variance"])))

    recon_summary = {
        "settled_orders_count": settled_total_count,
        "matched_orders_count": matched_count,
        "match_rate_pct": _r2(match_rate_pct),
        "fee_overcharge_count": overcharge_count,
        "under_settled_count": under_settled_count,
        "over_settled_count": over_settled_count,
        "pending_orders_count": pending_orders_count,
        "pending_amount_estimate": _r2(pending_amount_est),
        "expected_fee_settled": _r2(expected_fee_settled),
        "charged_fee_settled": _r2(charged_fee_settled),
        "fee_variance_total": _r2(fee_variance_total),
        "fee_overcharge_total": _r2(fee_overcharge_total),
        "total_bank_settled": _r2(total_bank_settled),
        "total_tcs_tds": _r2(total_tcs_tds),
        "total_refund_deducted": _r2(total_refund_deducted),
    }

    # Global KPIs
    gross_sales = float(orders["gross_amount"].sum())
    discounts = float(orders["discount"].sum())
    cancellations = float(orders["cancellation_value"].sum())
    refunds = float(orders["refund_amount"].sum())
    net_sales = float(orders["net_sales"].sum())
    cogs_total = float(orders["cogs_total"].sum())
    cm1 = float(orders["cm1"].sum())
    packaging_total = float(orders["packaging_total"].sum())
    forward_shipping = float(orders["shipping_cost"].sum())
    reverse_shipping = float(orders["reverse_shipping_cost"].sum())
    marketplace_fees = float(orders["effective_fee"].sum())
    cm2 = float(orders["cm2"].sum())
    ad_spend_total = float(ad_by_channel["ad_spend"].sum()) if not ad_by_channel.empty else 0.0
    attr_rev_total = float(ad_by_channel["attributed_revenue"].sum()) if not ad_by_channel.empty else 0.0
    new_cust_total = int(ad_by_channel["new_customers"].sum()) if not ad_by_channel.empty else 0
    cm3 = cm2 - ad_spend_total
    rto_cod_loss = float(orders["rto_cod_loss"].sum())

    active_orders = orders[~orders["is_cancelled"]]
    total_orders = int(active_orders["order_id"].nunique())
    cancelled_orders = int(orders[orders["is_cancelled"]]["order_id"].nunique())
    rto_orders = int(orders[orders["is_rto"]]["order_id"].nunique())
    returned_orders = int(orders[orders["order_status"] == "Returned"]["order_id"].nunique())
    cod_orders = int(active_orders[active_orders["payment_mode"] == "COD"]["order_id"].nunique())
    units_ordered = int(active_orders["quantity"].sum())
    units_returned = int(orders["returned_qty"].sum())
    aov = float(active_orders["net_before_returns"].sum()) / total_orders if total_orders else 0.0

    # Channel breakdown
    ad_map = ad_by_channel.set_index("channel").to_dict("index") if not ad_by_channel.empty else {}
    channels_out: list[dict[str, Any]] = []
    for ch, grp in orders.groupby("channel"):
        ch_active = grp[~grp["is_cancelled"]]
        ch_orders = int(ch_active["order_id"].nunique())
        ch_rto = int(grp[grp["is_rto"]]["order_id"].nunique())
        ch_cod = int(ch_active[ch_active["payment_mode"] == "COD"]["order_id"].nunique())
        ch_ad = ad_map.get(ch, {})
        ch_ad_spend = float(ch_ad.get("ad_spend", 0.0))
        ch_attr_rev = float(ch_ad.get("attributed_revenue", 0.0))
        ch_nc = int(ch_ad.get("new_customers", 0))
        ch_net = float(grp["net_sales"].sum())
        ch_cm1 = float(grp["cm1"].sum())
        ch_cm2 = float(grp["cm2"].sum())
        ch_cm3 = ch_cm2 - ch_ad_spend
        channels_out.append({
            "channel": ch,
            "orders": ch_orders,
            "units": int(ch_active["quantity"].sum()),
            "gross_sales": _r2(grp["gross_amount"].sum()),
            "discounts": _r2(grp["discount"].sum()),
            "cancellations": _r2(grp["cancellation_value"].sum()),
            "refunds": _r2(grp["refund_amount"].sum()),
            "net_sales": _r2(ch_net),
            "cogs": _r2(grp["cogs_total"].sum()),
            "cm1": _r2(ch_cm1),
            "cm2": _r2(ch_cm2),
            "cm2_pct": _r2(ch_cm2 / ch_net * 100) if ch_net else 0.0,
            "ad_spend": _r2(ch_ad_spend),
            "attributed_revenue": _r2(ch_attr_rev),
            "roas": _r2(ch_attr_rev / ch_ad_spend) if ch_ad_spend else 0.0,
            "new_customers": ch_nc,
            "cac": _r2(ch_ad_spend / ch_nc) if ch_nc else 0.0,
            "cm3": _r2(ch_cm3),
            "cm3_pct": _r2(ch_cm3 / ch_net * 100) if ch_net else 0.0,
            "fees": _r2(grp["effective_fee"].sum()),
            "shipping": _r2(grp["shipping_cost"].sum() + grp["reverse_shipping_cost"].sum()),
            "rto_orders": ch_rto,
            "rto_rate_pct": _r2(ch_rto / ch_orders * 100) if ch_orders else 0.0,
            "cod_share_pct": _r2(ch_cod / ch_orders * 100) if ch_orders else 0.0,
            "rto_cod_loss": _r2(grp["rto_cod_loss"].sum()),
            "fee_variance": _r2(channel_fee_variance.get(ch, 0.0)),
        })
    channels_out.sort(key=lambda c: -c["net_sales"])

    # Allocate ad spend proportionally to SKU net sales within each channel to estimate SKU CM3
    ch_net_lookup = {c["channel"]: c["net_sales"] for c in channels_out}
    orders["ch_ad_alloc"] = 0.0
    for ch, ad_info in ad_map.items():
        ch_ns = ch_net_lookup.get(ch, 0.0)
        if ch_ns > 0:
            mask = (orders["channel"] == ch) & (orders["net_sales"] > 0)
            orders.loc[mask, "ch_ad_alloc"] = orders.loc[mask, "net_sales"] / ch_ns * float(ad_info.get("ad_spend", 0.0))

    # SKU profitability table (includes zero-sale SKUs from sku_costs for completeness)
    sku_agg = orders.groupby("sku", as_index=False).agg(
        orders=("order_id", "nunique"),
        units_ordered=("shipped_qty", "sum"),
        units_returned=("returned_qty", "sum"),
        gross_sales=("gross_amount", "sum"),
        discounts=("discount", "sum"),
        cancellations=("cancellation_value", "sum"),
        refunds=("refund_amount", "sum"),
        net_sales=("net_sales", "sum"),
        cogs=("cogs_total", "sum"),
        packaging=("packaging_total", "sum"),
        shipping=("shipping_cost", "sum"),
        reverse_shipping=("reverse_shipping_cost", "sum"),
        fees=("effective_fee", "sum"),
        cm1=("cm1", "sum"),
        cm2=("cm2", "sum"),
        ad_spend_alloc=("ch_ad_alloc", "sum"),
        rto_orders=("is_rto", "sum"),
        rto_cod_loss=("rto_cod_loss", "sum"),
    )
    sku_full = sku_df.merge(sku_agg, on="sku", how="left").fillna(0.0)
    skus_out: list[dict[str, Any]] = []
    sku_velocity_map: dict[str, tuple[float, float]] = {}

    for row in sku_full.itertuples(index=False):
        ns = float(row.net_sales)
        cm2_v = float(row.cm2)
        ad_a = float(row.ad_spend_alloc)
        cm3_v = cm2_v - ad_a
        u_ord = int(row.units_ordered)
        avg_sp = (float(row.gross_sales) - float(row.discounts)) / u_ord if u_ord > 0 else float(row.mrp) * 0.8
        vel = u_ord / window_days
        sku_velocity_map[row.sku] = (vel, avg_sp)
        skus_out.append({
            "sku": row.sku,
            "product_name": row.product_name,
            "category": row.category,
            "unit_cogs": _r2(row.unit_cogs),
            "mrp": _r2(row.mrp),
            "orders": int(row.orders),
            "units_ordered": u_ord,
            "units_returned": int(row.units_returned),
            "gross_sales": _r2(row.gross_sales),
            "discounts": _r2(row.discounts),
            "refunds": _r2(row.refunds),
            "net_sales": _r2(ns),
            "cogs": _r2(row.cogs),
            "packaging": _r2(row.packaging),
            "shipping": _r2(row.shipping + row.reverse_shipping),
            "fees": _r2(row.fees),
            "cm1": _r2(row.cm1),
            "cm1_pct": _r2(float(row.cm1) / ns * 100) if ns else 0.0,
            "cm2": _r2(cm2_v),
            "cm2_pct": _r2(cm2_v / ns * 100) if ns else 0.0,
            "ad_spend_alloc": _r2(ad_a),
            "cm3": _r2(cm3_v),
            "cm3_pct": _r2(cm3_v / ns * 100) if ns else 0.0,
            "rto_orders": int(row.rto_orders),
            "rto_cod_loss": _r2(row.rto_cod_loss),
            "negative_margin": bool(cm2_v < 0),
            "avg_selling_price": _r2(avg_sp),
        })
    skus_out.sort(key=lambda s: -s["net_sales"])

    # Daily trend
    daily_orders = orders.groupby("order_date", as_index=False).agg(
        orders=("order_id", lambda s: s.nunique()),
        gross_sales=("gross_amount", "sum"),
        net_sales=("net_sales", "sum"),
        cm1=("cm1", "sum"),
        cm2=("cm2", "sum"),
        rto_cod_loss=("rto_cod_loss", "sum"),
    )
    daily_merged = daily_orders.merge(ad_by_day, on="order_date", how="left").fillna(0.0)
    daily_merged["cm3"] = daily_merged["cm2"] - daily_merged["ad_spend"]
    daily_trend = [
        {
            "date": row.order_date,
            "orders": int(row.orders),
            "gross_sales": _r2(row.gross_sales),
            "net_sales": _r2(row.net_sales),
            "cm1": _r2(row.cm1),
            "cm2": _r2(row.cm2),
            "ad_spend": _r2(row.ad_spend),
            "cm3": _r2(row.cm3),
            "rto_cod_loss": _r2(row.rto_cod_loss),
        }
        for row in daily_merged.sort_values("order_date").itertuples(index=False)
    ]

    # Inventory Analytics
    inventory_out: list[dict[str, Any]] = []
    if not inv_df.empty:
        # Use latest snapshot per (sku, location)
        inv_latest = inv_df.sort_values("snapshot_date").drop_duplicates(subset=["sku", "location"], keep="last")
        inv_enriched = inv_latest.merge(sku_df[["sku", "product_name", "category", "unit_cogs", "mrp"]], on="sku", how="left")
        for row in inv_enriched.itertuples(index=False):
            avail = max(0, int(row.on_hand_qty) - int(row.reserved_qty))
            inv_val = float(row.on_hand_qty) * float(row.unit_cogs)
            vel, avg_sp = sku_velocity_map.get(row.sku, (0.0, float(row.mrp) * 0.8))
            doc: float | None = (avail / vel) if vel > 0 else None

            if vel == 0 and avail > 0:
                status = "Dead Stock"
            elif avail == 0 or (doc is not None and doc < row.lead_time_days):
                status = "Stockout Risk"
            elif avail <= row.reorder_level or (doc is not None and doc < row.lead_time_days + 10):
                status = "Low Stock"
            elif doc is not None and doc > 90:
                status = "Slow Moving"
            else:
                status = "Healthy"

            reorder_qty = 0
            if status in ("Stockout Risk", "Low Stock"):
                target = math.ceil(vel * (int(row.lead_time_days) + 30))
                reorder_qty = max(0, target - avail)

            inventory_out.append({
                "snapshot_date": row.snapshot_date,
                "sku": row.sku,
                "product_name": row.product_name,
                "category": row.category,
                "location": row.location,
                "on_hand_qty": int(row.on_hand_qty),
                "reserved_qty": int(row.reserved_qty),
                "available_qty": avail,
                "reorder_level": int(row.reorder_level),
                "lead_time_days": int(row.lead_time_days),
                "unit_cogs": _r2(row.unit_cogs),
                "inventory_value": _r2(inv_val),
                "daily_velocity": _r2(vel),
                "days_of_cover": _r2(doc) if doc is not None else None,
                "status": status,
                "suggested_reorder_qty": reorder_qty,
                "avg_selling_price": _r2(avg_sp),
            })
        status_rank = {"Stockout Risk": 0, "Low Stock": 1, "Dead Stock": 2, "Slow Moving": 3, "Healthy": 4}
        inventory_out.sort(key=lambda i: (status_rank.get(i["status"], 9), i["days_of_cover"] if i["days_of_cover"] is not None else -1))

    inv_total_value = sum(i["inventory_value"] for i in inventory_out)
    inv_total_units = sum(i["available_qty"] for i in inventory_out)
    inv_counts = {
        "stockout_risk": sum(1 for i in inventory_out if i["status"] == "Stockout Risk"),
        "low_stock": sum(1 for i in inventory_out if i["status"] == "Low Stock"),
        "healthy": sum(1 for i in inventory_out if i["status"] == "Healthy"),
        "slow_moving": sum(1 for i in inventory_out if i["status"] == "Slow Moving"),
        "dead_stock": sum(1 for i in inventory_out if i["status"] == "Dead Stock"),
    }

    # Returns by reason
    returns_by_reason: list[dict[str, Any]] = []
    if not ret_enriched.empty:
        rgrp = ret_enriched.groupby(["return_type", "reason"], as_index=False).agg(
            count=("return_id", "count"),
            units=("quantity", "sum"),
            refund_amount=("refund_amount", "sum"),
            reverse_shipping=("reverse_shipping_cost", "sum"),
        )
        returns_by_reason = [
            {
                "return_type": row.return_type,
                "reason": row.reason,
                "count": int(row.count),
                "units": int(row.units),
                "refund_amount": _r2(row.refund_amount),
                "reverse_shipping": _r2(row.reverse_shipping),
            }
            for row in rgrp.sort_values("count", ascending=False).itertuples(index=False)
        ]

    kpis = {
        "gross_sales": _r2(gross_sales),
        "discounts": _r2(discounts),
        "cancellations": _r2(cancellations),
        "refunds": _r2(refunds),
        "net_sales": _r2(net_sales),
        "cogs": _r2(cogs_total),
        "cm1": _r2(cm1),
        "cm1_pct": _r2(cm1 / net_sales * 100) if net_sales else 0.0,
        "packaging_cost": _r2(packaging_total),
        "forward_shipping": _r2(forward_shipping),
        "reverse_shipping": _r2(reverse_shipping),
        "marketplace_fees": _r2(marketplace_fees),
        "cm2": _r2(cm2),
        "cm2_pct": _r2(cm2 / net_sales * 100) if net_sales else 0.0,
        "ad_spend": _r2(ad_spend_total),
        "attributed_revenue": _r2(attr_rev_total),
        "roas": _r2(attr_rev_total / ad_spend_total) if ad_spend_total else 0.0,
        "new_customers": new_cust_total,
        "cac": _r2(ad_spend_total / new_cust_total) if new_cust_total else 0.0,
        "cm2_per_order": _r2(cm2 / total_orders) if total_orders else 0.0,
        "cm3": _r2(cm3),
        "cm3_pct": _r2(cm3 / net_sales * 100) if net_sales else 0.0,
        "rto_cod_loss": _r2(rto_cod_loss),
        "total_orders": total_orders,
        "cancelled_orders": cancelled_orders,
        "returned_orders": returned_orders,
        "rto_orders": rto_orders,
        "rto_rate_pct": _r2(rto_orders / total_orders * 100) if total_orders else 0.0,
        "return_rate_pct": _r2(returned_orders / total_orders * 100) if total_orders else 0.0,
        "cod_share_pct": _r2(cod_orders / total_orders * 100) if total_orders else 0.0,
        "units_ordered": units_ordered,
        "units_returned": units_returned,
        "aov": _r2(aov),
        "negative_margin_skus": sum(1 for s in skus_out if s["negative_margin"]),
        "inventory_value": _r2(inv_total_value),
        "inventory_available_units": inv_total_units,
        "inventory_counts": inv_counts,
        "bank_settled": recon_summary["total_bank_settled"],
        "fee_overcharge_total": recon_summary["fee_overcharge_total"],
        "settlement_match_rate_pct": recon_summary["match_rate_pct"],
    }

    insights = _generate_insights(kpis, skus_out, channels_out, inventory_out, recon_summary)

    result: dict[str, Any] = {
        "meta": {
            "generated_at": datetime.now().isoformat(timespec="seconds"),
            "period_start": period_start.isoformat(),
            "period_end": period_end.isoformat(),
            "window_days": window_days,
            "currency": "INR",
        },
        "pipeline": {
            "files": file_stats,
            "total_rows": total_rows,
            "valid_rows": total_valid,
            "rejected_rows": total_rejected,
            "duplicate_rows": total_dups,
            "error_count": len([i for i in issues if i.severity == "error"]),
            "warning_count": len([i for i in issues if i.severity == "warning"]),
        },
        "validation_issues": [i.to_dict() for i in issues],
        "kpis": kpis,
        "daily_trend": daily_trend,
        "channels": channels_out,
        "skus": skus_out,
        "inventory": inventory_out,
        "reconciliation": {
            "summary": recon_summary,
            "discrepancies": discrepancies,
        },
        "returns_by_reason": returns_by_reason,
        "insights": insights,
    }

    if output_dir:
        _write_outputs(output_dir, result, issues)

    return result


def _write_outputs(output_dir: Path, result: dict[str, Any], issues: list[ValidationIssue]) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "dashboard_data.json").write_text(
        json.dumps(result, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    # Downloadable error report
    with (output_dir / "error_report.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["file_type", "row_number", "severity", "error_code", "reason", "raw_key"])
        writer.writeheader()
        for issue in issues:
            writer.writerow(issue.to_dict())

    # Channel summary export (totals match dashboard!)
    with (output_dir / "summary_report.csv").open("w", newline="", encoding="utf-8") as f:
        fields = ["channel", "orders", "gross_sales", "discounts", "cancellations", "refunds", "net_sales", "cogs", "cm1", "cm2", "ad_spend", "cm3", "rto_cod_loss", "fee_variance"]
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        for ch in result.get("channels", []):
            writer.writerow({k: ch[k] for k in fields})
        if result.get("kpis"):
            k = result["kpis"]
            writer.writerow({
                "channel": "TOTAL",
                "orders": k["total_orders"],
                "gross_sales": k["gross_sales"],
                "discounts": k["discounts"],
                "cancellations": k["cancellations"],
                "refunds": k["refunds"],
                "net_sales": k["net_sales"],
                "cogs": k["cogs"],
                "cm1": k["cm1"],
                "cm2": k["cm2"],
                "ad_spend": k["ad_spend"],
                "cm3": k["cm3"],
                "rto_cod_loss": k["rto_cod_loss"],
                "fee_variance": result["reconciliation"]["summary"]["fee_variance_total"],
            })


def main() -> None:
    parser = argparse.ArgumentParser(description="StockPilot CSV processing engine")
    parser.add_argument("--input", type=Path, required=True, help="Directory containing CSV input files")
    parser.add_argument("--output", type=Path, required=True, help="Directory to write JSON/CSV outputs")
    args = parser.parse_args()

    res = process_directory(args.input, args.output)
    k = res["kpis"]
    p = res["pipeline"]
    print(f"Processed {p['total_rows']} rows -> {p['valid_rows']} valid, {p['rejected_rows']} rejected, {p['duplicate_rows']} duplicates skipped.")
    if k:
        print(
            f"Net Sales: ₹{k['net_sales']:,.2f} | CM1: ₹{k['cm1']:,.2f} | "
            f"CM2: ₹{k['cm2']:,.2f} | CM3: ₹{k['cm3']:,.2f} | "
            f"RTO Loss: ₹{k['rto_cod_loss']:,.2f} | Fee Overcharges: ₹{k['fee_overcharge_total']:,.2f}"
        )


if __name__ == "__main__":
    main()
