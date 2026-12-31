# StockPilot

**The AI-powered operating intelligence platform for growing Indian businesses.**

StockPilot connects business data from spreadsheets and marketplaces (**Amazon, Flipkart, Myntra, Shopify, Retail Excel**), cleans and validates every row with zero silent data loss, calculates real contribution margins (**CM1 → CM2 → CM3**), tracks inventory health, reconciles marketplace fees against actual bank settlements, and delivers prioritized AI-backed recommendations.

---

## Architecture (Modular Monolith MVP)

```
e:\StockPilot
├── docs/
│   └── data-model-and-metrics.md   # Frozen schema, validation & CM1/CM2/CM3 rules
├── db/
│   └── schema.sql                  # Production PostgreSQL schema
├── data/
│   ├── templates/                  # 6 standard CSV upload templates
│   ├── sample/                     # Realistic 30-day Indian D2C & retail sample data
│   └── output/                     # Processed JSON snapshot, error_report.csv, summary_report.csv
├── engine/
│   ├── generate_sample_data.py     # Reproducible sample dataset generator
│   ├── processor.py                # Python + Pandas validation, reconciliation & BI engine
│   └── tests/test_processor.py     # Unit tests (margins, RTO, fee recon, duplicates, errors)
└── src/                            # Next.js 15 + TypeScript + Tailwind v4 + Recharts app
    ├── app/api/
    │   ├── dashboard/route.ts      # GET active snapshot
    │   ├── process/route.ts        # POST CSV uploads or reload sample data via Python engine
    │   └── download/route.ts       # GET error report, summary CSV, discrepancies & templates
    └── components/                 # Overview + 5 core areas + Data Upload pipeline
```

## 5 Core Areas Covered
1. **Sales Analytics** — Orders, units, AOV, Gross-to-Net bridge, daily trend, channel share, SKU table.
2. **Expense & Profit Analytics** — COGS, CM1, fulfilment & marketplace fees, CM2, ad spend/CAC/ROAS, CM3, RTO/COD leakage, negative-margin SKUs.
3. **Inventory Analytics** — Available stock, inventory value, daily velocity, Days of Cover (DoC), Stockout Risk / Low Stock / Healthy / Slow Moving / Dead Stock, suggested POs.
4. **Transaction & Reconciliation** — Expected vs charged fees, fee overcharges, under-settlements, pending payouts, UTRs, downloadable dispute CSV.
5. **Business Intelligence & AI** — Prioritized diagnostic cards (*What happened → Why → ₹ Impact → Action*) and a data-grounded **Ask StockPilot AI** Q&A bar (English & Hinglish).

## Quickstart

```bash
# 1. Generate sample data, run the processing engine & verify unit tests
python engine/generate_sample_data.py
python engine/processor.py --input data/sample --output data/output
python -m unittest discover -s engine/tests -v

# 2. Install & run the Next.js dashboard (Windows PowerShell: use npm.cmd if npm.ps1 is blocked)
npm.cmd install
npm.cmd run dev
```

Open [[http://localhost:3000](https://tushar-git45-datasentinel-data-quality-moni-dashboardapp-frp65y.streamlit.app/)]([http://localhost:3000](https://tushar-git45-datasentinel-data-quality-moni-dashboardapp-frp65y.streamlit.app/)) to explore the dashboard.

## Production Deployment Checklist
- Provision Managed PostgreSQL (Neon / Supabase) and run `db/schema.sql`.
- Configure object storage for raw CSV uploads and generated reports.
- Connect repository to Vercel with environment variables (`DATABASE_URL`, storage credentials, auth secret).
- Schedule daily cron/queue refresh for alerts and weekly profitability summary delivery.
- Add Shopify / Amazon / Flipkart API sync with idempotent keys after pilot validation.
