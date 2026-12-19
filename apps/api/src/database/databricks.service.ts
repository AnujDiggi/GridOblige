import { Injectable, Logger } from '@nestjs/common';
import { DatabricksAuthService } from './databricks-auth.service';

export interface DatabricksQueryResult<T = Record<string, any>> {
  columns: string[];
  rows: T[];
  rowCount: number;
  statementId: string;
}

/**
 * Zero-dependency Databricks SQL Statement Execution REST client (Node 22 fetch).
 * Supports OBO (`x-forwarded-access-token`), OAuth U2M via Databricks CLI, or PAT.
 */
@Injectable()
export class DatabricksService {
  private readonly logger = new Logger(DatabricksService.name);

  constructor(private readonly auth: DatabricksAuthService) {}

  get isConfigured(): boolean {
    return Boolean(this.auth.cleanHost && process.env.DATABRICKS_WAREHOUSE_ID);
  }

  get catalog(): string {
    return process.env.DATABRICKS_CATALOG || 'anuj_kumar';
  }

  get schema(): string {
    return process.env.DATABRICKS_SCHEMA || 'utilityflow';
  }

  get baseUrl(): string {
    return this.auth.cleanHost;
  }

  table(envKey: string, defaultName: string): string {
    const raw = (process.env[envKey] || defaultName).trim();
    if (raw.includes('.')) return raw;
    return `\`${this.catalog}\`.\`${this.schema}\`.\`${raw}\``;
  }

  async execute<T = Record<string, any>>(
    statement: string,
    parameters?: { name: string; value: string | number | null; type?: string }[],
    oboToken?: string,
  ): Promise<DatabricksQueryResult<T>> {
    if (!this.isConfigured) {
      throw new Error(
        'Databricks is not configured. Set DATABRICKS_HOST and DATABRICKS_WAREHOUSE_ID in apps/backend/.env.',
      );
    }

    const { token } = await this.auth.resolveAccessToken(oboToken);
    const url = `${this.baseUrl}/api/2.0/sql/statements`;
    const body: Record<string, any> = {
      warehouse_id: process.env.DATABRICKS_WAREHOUSE_ID,
      catalog: this.catalog,
      schema: this.schema,
      statement,
      wait_timeout: '30s',
      disposition: 'INLINE',
      format: 'JSON_ARRAY',
    };

    if (parameters && parameters.length > 0) {
      body.parameters = parameters.map((p) => ({
        name: p.name,
        value: p.value === null || p.value === undefined ? undefined : String(p.value),
        type: p.type,
      }));
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.message || data?.error_code || `HTTP ${res.status}`;
      throw new Error(`Databricks SQL API error: ${msg}`);
    }

    const state = data?.status?.state;
    if (state === 'PENDING' || state === 'RUNNING') {
      return this.pollStatement<T>(data.statement_id, token);
    }

    if (state !== 'SUCCEEDED') {
      const errMsg = data?.status?.error?.message || `Statement ended in state ${state}`;
      throw new Error(`Databricks SQL execution failed: ${errMsg}`);
    }

    return this.parseResult<T>(data);
  }

  private async pollStatement<T>(statementId: string, token: string): Promise<DatabricksQueryResult<T>> {
    const url = `${this.baseUrl}/api/2.0/sql/statements/${statementId}`;
    for (let attempt = 0; attempt < 20; attempt++) {
      await new Promise((r) => setTimeout(r, 1500));
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data: any = await res.json().catch(() => ({}));
      const state = data?.status?.state;
      if (state === 'SUCCEEDED') {
        return this.parseResult<T>(data);
      }
      if (state === 'FAILED' || state === 'CANCELED' || state === 'CLOSED') {
        const errMsg = data?.status?.error?.message || `Statement ended in state ${state}`;
        throw new Error(`Databricks SQL execution failed: ${errMsg}`);
      }
    }
    throw new Error(`Databricks SQL statement ${statementId} timed out while running.`);
  }

  private parseResult<T>(data: any): DatabricksQueryResult<T> {
    const schemaCols: { name: string }[] = data?.manifest?.schema?.columns || [];
    const columns = schemaCols.map((c) => c.name);
    const dataArray: any[][] = data?.result?.data_array || [];
    const rows = dataArray.map((arr) => {
      const obj: Record<string, any> = {};
      columns.forEach((col, i) => {
        obj[col] = arr[i];
      });
      return obj as T;
    });
    return {
      columns,
      rows,
      rowCount: data?.manifest?.total_row_count ?? rows.length,
      statementId: data?.statement_id || '',
    };
  }

  async testConnection(oboToken?: string) {
    if (!this.isConfigured) {
      return {
        connected: false,
        configured: false,
        message: 'Missing DATABRICKS_HOST or DATABRICKS_WAREHOUSE_ID in apps/backend/.env.',
      };
    }
    try {
      const authInfo = await this.auth.resolveAccessToken(oboToken);
      const res = await this.execute(
        'SELECT current_catalog() AS catalog, current_schema() AS schema, current_user() AS user',
        undefined,
        oboToken,
      );
      const info = res.rows[0] || {};
      this.logger.log(
        `Connected to Databricks as ${info.user} (${info.catalog}.${info.schema}) via ${authInfo.source}`,
      );
      return {
        connected: true,
        configured: true,
        authSource: authInfo.source,
        ...info,
        warehouseId: process.env.DATABRICKS_WAREHOUSE_ID,
      };
    } catch (err: any) {
      return {
        connected: false,
        configured: true,
        message: err.message,
      };
    }
  }

  async listTables(oboToken?: string) {
    const res = await this.execute(
      `SHOW TABLES IN \`${this.catalog}\`.\`${this.schema}\``,
      undefined,
      oboToken,
    );
    return res.rows;
  }

  async describeTable(tableName: string, oboToken?: string) {
    const safeName = tableName.replace(/[^a-zA-Z0-9_.-]/g, '');
    const qualified = safeName.includes('.')
      ? safeName
      : `\`${this.catalog}\`.\`${this.schema}\`.\`${safeName}\``;
    const res = await this.execute(`DESCRIBE TABLE ${qualified}`, undefined, oboToken);
    return res.rows;
  }

  async ensureAppTables(oboToken?: string) {
    const t = (envKey: string, def: string) => this.table(envKey, def);
    const regions = t('DBX_TABLE_REGIONS', 'regions');
    const roles = t('DBX_TABLE_ROLES', 'roles');
    const teams = t('DBX_TABLE_TEAMS', 'teams');
    const users = t('DBX_TABLE_USERS', 'users');
    const vendors = t('DBX_TABLE_VENDORS', 'vendors');
    const contracts = t('DBX_TABLE_CONTRACTS', 'contracts');
    const assets = t('DBX_TABLE_ASSETS', 'assets');
    const policies = t('DBX_TABLE_POLICIES', 'policies');
    const obligations = t('DBX_TABLE_OBLIGATIONS', 'obligations');
    const approvals = t('DBX_TABLE_APPROVALS', 'obligation_approvals');
    const evidence = t('DBX_TABLE_EVIDENCE', 'obligation_evidence');
    const audit = t('DBX_TABLE_AUDIT_EVENTS', 'audit_events');
    const proposals = t('DBX_TABLE_AI_PROPOSALS', 'ai_proposals');
    const assessments = t('DBX_TABLE_RISK_ASSESSMENTS', 'risk_assessments');
    const bronzeRaw = t('DBX_TABLE_BRONZE_RAW', 'bronze_raw_ingest');
    const etlRuns = t('DBX_TABLE_ETL_RUNS', 'bronze_ingest_runs');
    const goldView = t('DBX_TABLE_GOLD_KPI_VIEW', 'gold_kpi_daily_summary');

    const ddlStatements = [
      `CREATE SCHEMA IF NOT EXISTS \`${this.catalog}\`.\`${this.schema}\``,
      `CREATE TABLE IF NOT EXISTS ${regions} (region_id STRING NOT NULL, region_code STRING NOT NULL, region_name STRING NOT NULL, regulatory_body STRING, is_active BOOLEAN) USING DELTA`,
      `CREATE TABLE IF NOT EXISTS ${roles} (role_id STRING NOT NULL, role_name STRING NOT NULL, display_name STRING NOT NULL, description STRING, permissions_json STRING, is_active BOOLEAN, created_at TIMESTAMP) USING DELTA`,
      `CREATE TABLE IF NOT EXISTS ${teams} (team_id STRING NOT NULL, team_name STRING NOT NULL, specialty STRING NOT NULL, region_id STRING, lead_user_id STRING, created_at TIMESTAMP) USING DELTA`,
      `CREATE TABLE IF NOT EXISTS ${users} (user_id STRING NOT NULL, email STRING NOT NULL, password_hash STRING, full_name STRING NOT NULL, role_id STRING NOT NULL, region_scope STRING NOT NULL, team_id STRING, is_active BOOLEAN, created_at TIMESTAMP) USING DELTA`,
      `CREATE TABLE IF NOT EXISTS ${vendors} (vendor_id STRING NOT NULL, vendor_name STRING NOT NULL, contact_email STRING, tier STRING, historical_breaches INT, is_active BOOLEAN, source_system STRING, updated_at TIMESTAMP) USING DELTA`,
      `CREATE TABLE IF NOT EXISTS ${contracts} (contract_id STRING NOT NULL, vendor_id STRING NOT NULL, contract_title STRING NOT NULL, region_id STRING NOT NULL, asset_tier STRING NOT NULL, sla_penalty_usd DOUBLE, start_date DATE, end_date DATE, status STRING, source_system STRING, updated_at TIMESTAMP) USING DELTA`,
      `CREATE TABLE IF NOT EXISTS ${assets} (asset_id STRING NOT NULL, asset_name STRING NOT NULL, asset_type STRING NOT NULL, region_id STRING NOT NULL, criticality_tier STRING NOT NULL, contract_id STRING) USING DELTA`,
      `CREATE TABLE IF NOT EXISTS ${policies} (policy_id STRING NOT NULL, category STRING NOT NULL, title STRING NOT NULL, approved_guidance STRING NOT NULL, default_sla_days INT NOT NULL, keywords_json STRING, version STRING, is_active BOOLEAN, effective_from DATE, updated_at TIMESTAMP) USING DELTA`,
      `CREATE TABLE IF NOT EXISTS ${obligations} (case_id STRING NOT NULL, contract_id STRING NOT NULL, asset_id STRING, region_id STRING NOT NULL, raw_text STRING NOT NULL, extracted_summary STRING, category STRING NOT NULL, due_date DATE NOT NULL, recurrence STRING, evidence_required STRING, status STRING NOT NULL, assigned_owner_id STRING, assigned_team_id STRING, ds_risk_score INT, ds_risk_band STRING, created_by_user_id STRING NOT NULL, created_at TIMESTAMP NOT NULL, updated_at TIMESTAMP NOT NULL, completed_at TIMESTAMP) USING DELTA`,
      `CREATE TABLE IF NOT EXISTS ${approvals} (approval_id STRING NOT NULL, case_id STRING NOT NULL, approver_user_id STRING NOT NULL, decision STRING NOT NULL, comment STRING, override_owner_id STRING, override_due_date DATE, override_category STRING, decided_at TIMESTAMP NOT NULL) USING DELTA`,
      `CREATE TABLE IF NOT EXISTS ${evidence} (evidence_id STRING NOT NULL, case_id STRING NOT NULL, uploaded_by_user_id STRING NOT NULL, file_name STRING NOT NULL, storage_url STRING NOT NULL, mime_type STRING, checksum STRING, verified_by_user_id STRING, uploaded_at TIMESTAMP NOT NULL) USING DELTA`,
      `CREATE TABLE IF NOT EXISTS ${audit} (event_id STRING NOT NULL, case_id STRING, actor_user_id STRING, actor_role STRING NOT NULL, actor_name STRING NOT NULL, action STRING NOT NULL, old_status STRING, new_status STRING, details_json STRING, ip_address STRING, timestamp TIMESTAMP NOT NULL) USING DELTA`,
      `CREATE TABLE IF NOT EXISTS ${proposals} (proposal_id STRING NOT NULL, case_id STRING NOT NULL, provider STRING NOT NULL, model_name STRING, summary STRING, suggested_category STRING, suggested_owner_id STRING, suggested_due_date DATE, suggested_next_step STRING, matched_policy_ids_json STRING, confidence DOUBLE, created_at TIMESTAMP NOT NULL) USING DELTA`,
      `CREATE TABLE IF NOT EXISTS ${assessments} (assessment_id STRING NOT NULL, case_id STRING NOT NULL, model_version STRING NOT NULL, category STRING NOT NULL, category_confidence DOUBLE, risk_score INT NOT NULL, risk_band STRING NOT NULL, factors_json STRING, explanation STRING, scored_at TIMESTAMP NOT NULL) USING DELTA`,
      `CREATE TABLE IF NOT EXISTS ${bronzeRaw} (ingest_id STRING NOT NULL, run_id STRING NOT NULL, source_system STRING NOT NULL, entity_type STRING NOT NULL, payload_json STRING NOT NULL, ingested_at TIMESTAMP NOT NULL) USING DELTA`,
      `CREATE TABLE IF NOT EXISTS ${etlRuns} (run_id STRING NOT NULL, source_file STRING NOT NULL, raw_count INT NOT NULL, accepted_count INT NOT NULL, deduped_count INT NOT NULL, rejected_count INT NOT NULL, notes STRING, executed_at TIMESTAMP NOT NULL) USING DELTA`,
      `CREATE OR REPLACE VIEW ${goldView} AS
        SELECT current_date() AS snapshot_date, o.region_id, r.region_name, o.category, o.status,
               COALESCE(o.ds_risk_band, 'UNSCORED') AS risk_band, COUNT(*) AS case_count,
               SUM(CASE WHEN o.due_date < current_date() AND o.status NOT IN ('COMPLETED','REJECTED') THEN 1 ELSE 0 END) AS overdue_count,
               ROUND(AVG(CASE WHEN o.completed_at IS NOT NULL THEN (unix_timestamp(o.completed_at) - unix_timestamp(o.created_at)) / 3600.0 ELSE NULL END), 1) AS avg_turnaround_hours,
               SUM(CASE WHEN o.status NOT IN ('COMPLETED','REJECTED') THEN COALESCE(c.sla_penalty_usd, 0) ELSE 0 END) AS open_sla_exposure_usd
        FROM ${obligations} o
        LEFT JOIN ${regions} r ON o.region_id = r.region_id
        LEFT JOIN ${contracts} c ON o.contract_id = c.contract_id
        GROUP BY o.region_id, r.region_name, o.category, o.status, COALESCE(o.ds_risk_band, 'UNSCORED')`,
    ];

    for (const ddl of ddlStatements) {
      await this.execute(ddl, undefined, oboToken);
    }
    this.logger.log(
      `Verified schema '${this.catalog}.${this.schema}': 16 Delta tables + 1 Gold KPI view ready.`,
    );
    return { tablesVerified: 16, viewsVerified: 1, catalog: this.catalog, schema: this.schema };
  }
}
