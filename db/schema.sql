-- StockPilot Production PostgreSQL Schema (v1.0 MVP)
-- Separates raw uploads, cleaned canonical rows, validation errors,
-- computed KPI snapshots, and exception alerts per workspace.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. Workspaces & Access Control
-- ---------------------------------------------------------------------------
CREATE TABLE workspaces (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,
    gstin           TEXT,
    currency        TEXT NOT NULL DEFAULT 'INR',
    timezone        TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE workspace_members (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    email           TEXT NOT NULL,
    full_name       TEXT,
    role            TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'analyst', 'viewer')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (workspace_id, email)
);

-- ---------------------------------------------------------------------------
-- 2. Raw File Uploads & Validation Error Log (Zero Silent Data Loss)
-- ---------------------------------------------------------------------------
CREATE TABLE upload_batches (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    file_type       TEXT NOT NULL CHECK (file_type IN ('sku_costs', 'orders', 'returns', 'settlements', 'ad_spend', 'inventory')),
    original_name   TEXT NOT NULL,
    storage_key     TEXT NOT NULL,
    total_rows      INTEGER NOT NULL DEFAULT 0,
    valid_rows      INTEGER NOT NULL DEFAULT 0,
    rejected_rows   INTEGER NOT NULL DEFAULT 0,
    duplicate_rows  INTEGER NOT NULL DEFAULT 0,
    status          TEXT NOT NULL DEFAULT 'processed' CHECK (status IN ('pending', 'processing', 'processed', 'failed')),
    uploaded_by     UUID REFERENCES workspace_members(id),
    uploaded_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE validation_errors (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    batch_id        UUID NOT NULL REFERENCES upload_batches(id) ON DELETE CASCADE,
    file_type       TEXT NOT NULL,
    row_number      INTEGER NOT NULL,
    severity        TEXT NOT NULL CHECK (severity IN ('error', 'warning')),
    error_code      TEXT NOT NULL,
    reason          TEXT NOT NULL,
    raw_key         TEXT,
    raw_payload     JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 3. Cleaned Canonical Business Tables (Idempotent Upserts)
-- ---------------------------------------------------------------------------
CREATE TABLE sku_costs (
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    sku             TEXT NOT NULL,
    product_name    TEXT NOT NULL,
    category        TEXT NOT NULL,
    unit_cogs       NUMERIC(12, 2) NOT NULL CHECK (unit_cogs >= 0),
    packaging_cost  NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (packaging_cost >= 0),
    mrp             NUMERIC(12, 2) NOT NULL CHECK (mrp >= 0),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (workspace_id, sku)
);

CREATE TABLE orders (
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    order_id        TEXT NOT NULL,
    sku             TEXT NOT NULL,
    order_date      DATE NOT NULL,
    channel         TEXT NOT NULL CHECK (channel IN ('Amazon', 'Flipkart', 'Myntra', 'Shopify', 'Retail Excel')),
    quantity        INTEGER NOT NULL CHECK (quantity > 0),
    gross_amount    NUMERIC(12, 2) NOT NULL CHECK (gross_amount >= 0),
    discount        NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
    order_status    TEXT NOT NULL CHECK (order_status IN ('Delivered', 'Cancelled', 'Returned', 'RTO', 'In Transit')),
    payment_mode    TEXT NOT NULL CHECK (payment_mode IN ('Prepaid', 'COD')),
    expected_fee    NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (expected_fee >= 0),
    shipping_cost   NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (shipping_cost >= 0),
    customer_id     TEXT NOT NULL,
    batch_id        UUID REFERENCES upload_batches(id),
    PRIMARY KEY (workspace_id, order_id, sku)
);
CREATE INDEX idx_orders_ws_date ON orders (workspace_id, order_date);
CREATE INDEX idx_orders_ws_channel ON orders (workspace_id, channel);

CREATE TABLE returns (
    workspace_id          UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    return_id             TEXT NOT NULL,
    order_id              TEXT NOT NULL,
    sku                   TEXT NOT NULL,
    return_date           DATE NOT NULL,
    channel               TEXT NOT NULL,
    quantity              INTEGER NOT NULL CHECK (quantity > 0),
    refund_amount         NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (refund_amount >= 0),
    return_type           TEXT NOT NULL CHECK (return_type IN ('Customer Return', 'RTO')),
    reverse_shipping_cost NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (reverse_shipping_cost >= 0),
    recoverable           BOOLEAN NOT NULL DEFAULT TRUE,
    reason                TEXT,
    batch_id              UUID REFERENCES upload_batches(id),
    PRIMARY KEY (workspace_id, return_id, order_id, sku)
);

CREATE TABLE settlements (
    workspace_id     UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    settlement_id    TEXT NOT NULL,
    order_id         TEXT NOT NULL,
    settlement_date  DATE NOT NULL,
    channel          TEXT NOT NULL,
    gross_collected  NUMERIC(12, 2) NOT NULL DEFAULT 0,
    charged_fee      NUMERIC(12, 2) NOT NULL DEFAULT 0,
    tax_tcs_tds      NUMERIC(12, 2) NOT NULL DEFAULT 0,
    refund_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0,
    net_settled      NUMERIC(12, 2) NOT NULL,
    bank_utr         TEXT,
    batch_id         UUID REFERENCES upload_batches(id),
    PRIMARY KEY (workspace_id, settlement_id, order_id)
);

CREATE TABLE ad_spend (
    workspace_id       UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    spend_date         DATE NOT NULL,
    channel            TEXT NOT NULL,
    campaign_id        TEXT NOT NULL,
    campaign_name      TEXT,
    ad_spend           NUMERIC(12, 2) NOT NULL CHECK (ad_spend >= 0),
    attributed_revenue NUMERIC(12, 2) NOT NULL DEFAULT 0,
    new_customers      INTEGER NOT NULL DEFAULT 0,
    batch_id           UUID REFERENCES upload_batches(id),
    PRIMARY KEY (workspace_id, spend_date, channel, campaign_id)
);

CREATE TABLE inventory_snapshots (
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    snapshot_date  DATE NOT NULL,
    sku            TEXT NOT NULL,
    location       TEXT NOT NULL,
    on_hand_qty    INTEGER NOT NULL CHECK (on_hand_qty >= 0),
    reserved_qty   INTEGER NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0),
    reorder_level  INTEGER NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
    lead_time_days INTEGER NOT NULL DEFAULT 7 CHECK (lead_time_days >= 0),
    batch_id       UUID REFERENCES upload_batches(id),
    PRIMARY KEY (workspace_id, snapshot_date, sku, location)
);

-- ---------------------------------------------------------------------------
-- 4. Computed Analytics Snapshots & BI Exception Alerts
-- ---------------------------------------------------------------------------
CREATE TABLE kpi_snapshots (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    period_start    DATE NOT NULL,
    period_end      DATE NOT NULL,
    net_sales       NUMERIC(14, 2) NOT NULL,
    cm1             NUMERIC(14, 2) NOT NULL,
    cm2             NUMERIC(14, 2) NOT NULL,
    cm3             NUMERIC(14, 2) NOT NULL,
    rto_cod_loss    NUMERIC(14, 2) NOT NULL,
    fee_variance    NUMERIC(14, 2) NOT NULL,
    payload_json    JSONB NOT NULL,
    computed_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE exception_alerts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    severity        TEXT NOT NULL CHECK (severity IN ('critical', 'warning', 'info')),
    category        TEXT NOT NULL CHECK (category IN ('profitability', 'reconciliation', 'rto', 'marketing', 'inventory')),
    title           TEXT NOT NULL,
    what_happened   TEXT NOT NULL,
    why             TEXT NOT NULL,
    action          TEXT NOT NULL,
    impact_inr      NUMERIC(14, 2) NOT NULL DEFAULT 0,
    is_resolved     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
