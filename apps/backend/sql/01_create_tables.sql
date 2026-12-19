-- =============================================================================
-- GridOblige (APP-009): Contract Obligation Tracking Application - Utilities
-- Databricks Unity Catalog Delta Lake DDL (15 Tables + 1 Gold KPI View)
-- =============================================================================
-- Instructions:
--   1. Targets catalog `anuj_kumar` and schema `utilityflow`.
--   2. Run this entire script in Databricks SQL Editor (or let NestJS auto-create on startup).
--   3. Upload the CSV files from `databricks/csv/` in the order listed in
--      `databricks/README.md`.
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS `anuj_kumar`.`utilityflow`;
USE CATALOG `anuj_kumar`;
USE SCHEMA `utilityflow`;

-- -----------------------------------------------------------------------------
-- 1. ORGANIZATION & ACCESS (RBAC)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS regions (
  region_id       STRING  NOT NULL,
  region_code     STRING  NOT NULL,
  region_name     STRING  NOT NULL,
  regulatory_body STRING,
  is_active       BOOLEAN,
  CONSTRAINT pk_regions PRIMARY KEY (region_id) NOT ENFORCED
) USING DELTA
COMMENT 'Utility operating regions used for row-level RBAC scoping';

CREATE TABLE IF NOT EXISTS teams (
  team_id       STRING NOT NULL,
  team_name     STRING NOT NULL,
  specialty     STRING NOT NULL,
  region_id     STRING,
  lead_user_id  STRING,
  created_at    TIMESTAMP,
  CONSTRAINT pk_teams PRIMARY KEY (team_id) NOT ENFORCED
) USING DELTA
COMMENT 'Operational and compliance departments that own obligations';

CREATE TABLE IF NOT EXISTS roles (
  role_id          STRING  NOT NULL,
  role_name        STRING  NOT NULL, -- REQUESTER | APPROVER | AUDITOR | ADMIN
  display_name     STRING  NOT NULL,
  description      STRING,
  permissions_json STRING,
  is_active        BOOLEAN,
  created_at       TIMESTAMP,
  CONSTRAINT pk_roles PRIMARY KEY (role_id) NOT ENFORCED
) USING DELTA
COMMENT 'Normalized RBAC roles and permission definitions';

CREATE TABLE IF NOT EXISTS users (
  user_id       STRING  NOT NULL,
  email         STRING  NOT NULL,
  password_hash STRING,
  full_name     STRING  NOT NULL,
  role_id       STRING  NOT NULL, -- FK -> roles.role_id
  region_scope  STRING  NOT NULL, -- region_name or ALL
  team_id       STRING,
  is_active     BOOLEAN,
  created_at    TIMESTAMP,
  CONSTRAINT pk_users PRIMARY KEY (user_id) NOT ENFORCED
) USING DELTA
COMMENT 'Application users mapped to roles via role_id (synthetic/non-PII)';

-- -----------------------------------------------------------------------------
-- 2. MASTER / REFERENCE DATA (SILVER LAYER)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vendors (
  vendor_id           STRING  NOT NULL,
  vendor_name         STRING  NOT NULL,
  contact_email       STRING,
  tier                STRING,
  historical_breaches INT,
  is_active           BOOLEAN,
  source_system       STRING,
  updated_at          TIMESTAMP,
  CONSTRAINT pk_vendors PRIMARY KEY (vendor_id) NOT ENFORCED
) USING DELTA
COMMENT 'Utility contractors and historical SLA breach counts';

CREATE TABLE IF NOT EXISTS contracts (
  contract_id     STRING NOT NULL,
  vendor_id       STRING NOT NULL,
  contract_title  STRING NOT NULL,
  region_id       STRING NOT NULL,
  asset_tier      STRING NOT NULL, -- Tier-1 Critical | Tier-2 Standard
  sla_penalty_usd DOUBLE,
  start_date      DATE,
  end_date        DATE,
  status          STRING,          -- ACTIVE | EXPIRED | DRAFT
  source_system   STRING,
  updated_at      TIMESTAMP,
  CONSTRAINT pk_contracts PRIMARY KEY (contract_id) NOT ENFORCED
) USING DELTA
COMMENT 'Curated ERP/CLM utility contracts';

CREATE TABLE IF NOT EXISTS assets (
  asset_id         STRING NOT NULL,
  asset_name       STRING NOT NULL,
  asset_type       STRING NOT NULL, -- Substation | Feeder | SCADA Gateway | Meter Network
  region_id        STRING NOT NULL,
  criticality_tier STRING NOT NULL,
  contract_id      STRING,
  CONSTRAINT pk_assets PRIMARY KEY (asset_id) NOT ENFORCED
) USING DELTA
COMMENT 'Utility grid assets linked to maintenance, safety, and cyber obligations';

CREATE TABLE IF NOT EXISTS policies (
  policy_id         STRING  NOT NULL,
  category          STRING  NOT NULL, -- Regulatory | Safety | Maintenance | Cybersecurity | Billing
  title             STRING  NOT NULL,
  approved_guidance STRING  NOT NULL,
  default_sla_days  INT     NOT NULL,
  keywords_json     STRING,
  version           STRING,
  is_active         BOOLEAN,
  effective_from    DATE,
  updated_at        TIMESTAMP,
  CONSTRAINT pk_policies PRIMARY KEY (policy_id) NOT ENFORCED
) USING DELTA
COMMENT 'Approved utility compliance standards retrieved for AI grounding (RAG)';

-- -----------------------------------------------------------------------------
-- 3. OPERATIONAL WORKFLOW TABLES
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS obligations (
  case_id            STRING NOT NULL,
  contract_id        STRING NOT NULL,
  asset_id           STRING,
  region_id          STRING NOT NULL,
  raw_text           STRING NOT NULL,
  extracted_summary  STRING,
  category           STRING NOT NULL,
  due_date           DATE   NOT NULL,
  recurrence         STRING,          -- One-Time | Monthly | Quarterly | Semi-Annual | Annual
  evidence_required  STRING,
  status             STRING NOT NULL, -- SUBMITTED | AI_ANALYZED | PENDING_APPROVAL | APPROVED | REJECTED | IN_PROGRESS | COMPLETED
  assigned_owner_id  STRING,
  assigned_team_id   STRING,
  ds_risk_score      INT,
  ds_risk_band       STRING,          -- LOW | MEDIUM | HIGH | CRITICAL
  created_by_user_id STRING NOT NULL,
  created_at         TIMESTAMP NOT NULL,
  updated_at         TIMESTAMP NOT NULL,
  completed_at       TIMESTAMP,
  CONSTRAINT pk_obligations PRIMARY KEY (case_id) NOT ENFORCED
) USING DELTA
COMMENT 'Main contract obligation tracking cases';

CREATE TABLE IF NOT EXISTS obligation_approvals (
  approval_id       STRING    NOT NULL,
  case_id           STRING    NOT NULL,
  approver_user_id  STRING    NOT NULL,
  decision          STRING    NOT NULL, -- APPROVED | REJECTED | EDITED_AND_APPROVED
  comment           STRING,
  override_owner_id STRING,
  override_due_date DATE,
  override_category STRING,
  decided_at        TIMESTAMP NOT NULL,
  CONSTRAINT pk_obligation_approvals PRIMARY KEY (approval_id) NOT ENFORCED
) USING DELTA
COMMENT 'Human approval gate decisions and field overrides';

CREATE TABLE IF NOT EXISTS obligation_evidence (
  evidence_id         STRING    NOT NULL,
  case_id             STRING    NOT NULL,
  uploaded_by_user_id STRING    NOT NULL,
  file_name           STRING    NOT NULL,
  storage_url         STRING    NOT NULL,
  mime_type           STRING,
  checksum            STRING,
  verified_by_user_id STRING,
  uploaded_at         TIMESTAMP NOT NULL,
  CONSTRAINT pk_obligation_evidence PRIMARY KEY (evidence_id) NOT ENFORCED
) USING DELTA
COMMENT 'Uploaded compliance evidence files stored in Unity Catalog Volumes / object store';

CREATE TABLE IF NOT EXISTS audit_events (
  event_id      STRING    NOT NULL,
  case_id       STRING,
  actor_user_id STRING,
  actor_role    STRING    NOT NULL,
  actor_name    STRING    NOT NULL,
  action        STRING    NOT NULL,
  old_status    STRING,
  new_status    STRING,
  details_json  STRING,
  ip_address    STRING,
  timestamp     TIMESTAMP NOT NULL,
  CONSTRAINT pk_audit_events PRIMARY KEY (event_id) NOT ENFORCED
) USING DELTA
COMMENT 'Append-only immutable audit trail of user, AI, RBAC, and workflow events';

-- -----------------------------------------------------------------------------
-- 4. AI & DATA SCIENCE TRACEABILITY TABLES
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_proposals (
  proposal_id             STRING    NOT NULL,
  case_id                 STRING    NOT NULL,
  provider                STRING    NOT NULL,
  model_name              STRING,
  summary                 STRING,
  suggested_category      STRING,
  suggested_owner_id      STRING,
  suggested_due_date      DATE,
  suggested_next_step     STRING,
  matched_policy_ids_json STRING,
  confidence              DOUBLE,
  created_at              TIMESTAMP NOT NULL,
  CONSTRAINT pk_ai_proposals PRIMARY KEY (proposal_id) NOT ENFORCED
) USING DELTA
COMMENT 'Auditable AI/LLM extraction outputs and grounded policy citations';

CREATE TABLE IF NOT EXISTS risk_assessments (
  assessment_id       STRING    NOT NULL,
  case_id             STRING    NOT NULL,
  model_version       STRING    NOT NULL,
  category            STRING    NOT NULL,
  category_confidence DOUBLE,
  risk_score          INT       NOT NULL,
  risk_band           STRING    NOT NULL,
  factors_json        STRING,
  explanation         STRING,
  scored_at           TIMESTAMP NOT NULL,
  CONSTRAINT pk_risk_assessments PRIMARY KEY (assessment_id) NOT ENFORCED
) USING DELTA
COMMENT 'Versioned explainable DS risk scores and signal factor contributions';

-- -----------------------------------------------------------------------------
-- 5. DATA ENGINEERING (BRONZE) & BI (GOLD)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bronze_raw_ingest (
  ingest_id     STRING    NOT NULL,
  run_id        STRING    NOT NULL,
  source_system STRING    NOT NULL,
  entity_type   STRING    NOT NULL, -- contract | obligation | vendor | policy
  payload_json  STRING    NOT NULL,
  ingested_at   TIMESTAMP NOT NULL,
  CONSTRAINT pk_bronze_raw_ingest PRIMARY KEY (ingest_id) NOT ENFORCED
) USING DELTA
COMMENT 'Raw immutable payloads landed from ERP, CRM, partner feeds, or file uploads';

CREATE TABLE IF NOT EXISTS bronze_ingest_runs (
  run_id         STRING    NOT NULL,
  source_file    STRING    NOT NULL,
  raw_count      INT       NOT NULL,
  accepted_count INT       NOT NULL,
  deduped_count  INT       NOT NULL,
  rejected_count INT       NOT NULL,
  notes          STRING,
  executed_at    TIMESTAMP NOT NULL,
  CONSTRAINT pk_bronze_ingest_runs PRIMARY KEY (run_id) NOT ENFORCED
) USING DELTA
COMMENT 'ETL curation run metrics and data quality lineage';

-- -----------------------------------------------------------------------------
-- 6. GOLD BI VIEW (Live Aggregations for Operational Dashboard)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW gold_kpi_daily_summary AS
SELECT
  current_date()                                                              AS snapshot_date,
  o.region_id,
  r.region_name,
  o.category,
  o.status,
  COALESCE(o.ds_risk_band, 'UNSCORED')                                        AS risk_band,
  COUNT(*)                                                                    AS case_count,
  SUM(CASE
        WHEN o.due_date < current_date()
         AND o.status NOT IN ('COMPLETED', 'REJECTED')
        THEN 1 ELSE 0
      END)                                                                    AS overdue_count,
  ROUND(AVG(
    CASE
      WHEN o.completed_at IS NOT NULL
      THEN (unix_timestamp(o.completed_at) - unix_timestamp(o.created_at)) / 3600.0
      ELSE NULL
    END
  ), 1)                                                                       AS avg_turnaround_hours,
  SUM(CASE
        WHEN o.status NOT IN ('COMPLETED', 'REJECTED')
        THEN COALESCE(c.sla_penalty_usd, 0)
        ELSE 0
      END)                                                                    AS open_sla_exposure_usd
FROM obligations o
LEFT JOIN regions   r ON o.region_id   = r.region_id
LEFT JOIN contracts c ON o.contract_id = c.contract_id
GROUP BY o.region_id, r.region_name, o.category, o.status, COALESCE(o.ds_risk_band, 'UNSCORED');
