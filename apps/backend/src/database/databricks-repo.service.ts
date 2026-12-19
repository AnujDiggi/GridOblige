import { Injectable } from '@nestjs/common';
import { DatabricksService } from './databricks.service';

export interface Param {
  name: string;
  value: string | number | null | undefined;
  type?: 'STRING' | 'INT' | 'DOUBLE' | 'DATE' | 'TIMESTAMP' | 'BOOLEAN';
}

/**
 * Clean, parameterized query helper over Databricks Unity Catalog Delta tables (`anuj_kumar.utilityflow`).
 */
@Injectable()
export class DatabricksRepoService {
  private policiesCache: { data: any[]; expiresAt: number } | null = null;

  constructor(private readonly dbx: DatabricksService) {}

  t = {
    regions: () => this.dbx.table('DBX_TABLE_REGIONS', 'regions'),
    roles: () => this.dbx.table('DBX_TABLE_ROLES', 'roles'),
    teams: () => this.dbx.table('DBX_TABLE_TEAMS', 'teams'),
    users: () => this.dbx.table('DBX_TABLE_USERS', 'users'),
    vendors: () => this.dbx.table('DBX_TABLE_VENDORS', 'vendors'),
    contracts: () => this.dbx.table('DBX_TABLE_CONTRACTS', 'contracts'),
    assets: () => this.dbx.table('DBX_TABLE_ASSETS', 'assets'),
    policies: () => this.dbx.table('DBX_TABLE_POLICIES', 'policies'),
    obligations: () => this.dbx.table('DBX_TABLE_OBLIGATIONS', 'obligations'),
    approvals: () => this.dbx.table('DBX_TABLE_APPROVALS', 'obligation_approvals'),
    evidence: () => this.dbx.table('DBX_TABLE_EVIDENCE', 'obligation_evidence'),
    audit: () => this.dbx.table('DBX_TABLE_AUDIT_EVENTS', 'audit_events'),
    proposals: () => this.dbx.table('DBX_TABLE_AI_PROPOSALS', 'ai_proposals'),
    assessments: () => this.dbx.table('DBX_TABLE_RISK_ASSESSMENTS', 'risk_assessments'),
    etlRuns: () => this.dbx.table('DBX_TABLE_ETL_RUNS', 'bronze_ingest_runs'),
    goldView: () => this.dbx.table('DBX_TABLE_GOLD_KPI_VIEW', 'gold_kpi_daily_summary'),
  };

  /** Execute parameterized SQL safely using Databricks SQL Statements REST parameters */
  async query<T = Record<string, any>>(sql: string, params: Param[] = [], oboToken?: string): Promise<T[]> {
    const cleanParams = params
      .filter((p) => p.value !== undefined && p.value !== null)
      .map((p) => ({
        name: p.name,
        value: String(p.value),
        type: p.type,
      }));
    const res = await this.dbx.execute<T>(sql, cleanParams, oboToken);
    return res.rows;
  }

  /** Safe literal conversion for nullable values inside VALUES (...) when type casting is needed */
  sqlNullable(val: string | number | null | undefined, type: 'STRING' | 'INT' | 'DOUBLE' | 'DATE' | 'TIMESTAMP' = 'STRING'): string {
    if (val === null || val === undefined || val === '') {
      return `CAST(NULL AS ${type})`;
    }
    if (type === 'INT') return `CAST(${Math.trunc(Number(val))} AS INT)`;
    if (type === 'DOUBLE') return `CAST(${Number(val)} AS DOUBLE)`;
    const escaped = String(val).replace(/\\/g, '\\\\').replace(/'/g, "''");
    if (type === 'DATE') return `CAST('${escaped}' AS DATE)`;
    if (type === 'TIMESTAMP') return `CAST('${escaped}' AS TIMESTAMP)`;
    return `'${escaped}'`;
  }

  async getRegions(oboToken?: string) {
    return this.query(
      `SELECT DISTINCT region_id, region_code, region_name, regulatory_body, is_active
       FROM ${this.t.regions()} ORDER BY region_id`,
      [],
      oboToken,
    );
  }

  async getContracts(oboToken?: string) {
    return this.query(
      `SELECT
         c.contract_id,
         c.vendor_id,
         COALESCE(v.vendor_name, c.vendor_id) AS vendor_name,
         c.contract_title,
         c.region_id,
         COALESCE(r.region_name, c.region_id) AS region,
         c.asset_tier,
         CAST(COALESCE(c.sla_penalty_usd, 0) AS DOUBLE) AS sla_penalty_usd,
         CAST(COALESCE(v.historical_breaches, 0) AS INT) AS historical_breaches,
         c.start_date,
         c.end_date,
         c.status,
         c.source_system
       FROM ${this.t.contracts()} c
       LEFT JOIN ${this.t.vendors()} v ON c.vendor_id = v.vendor_id
       LEFT JOIN (SELECT DISTINCT region_id, region_name FROM ${this.t.regions()}) r
         ON c.region_id = r.region_id
       ORDER BY c.contract_id ASC`,
      [],
      oboToken,
    );
  }

  async getContractById(contractId: string, oboToken?: string) {
    const rows = await this.query(
      `SELECT
         c.contract_id,
         c.vendor_id,
         COALESCE(v.vendor_name, c.vendor_id) AS vendor_name,
         c.contract_title,
         c.region_id,
         COALESCE(r.region_name, c.region_id) AS region,
         c.asset_tier,
         CAST(COALESCE(c.sla_penalty_usd, 0) AS DOUBLE) AS sla_penalty_usd,
         CAST(COALESCE(v.historical_breaches, 0) AS INT) AS historical_breaches,
         c.start_date,
         c.end_date,
         c.status,
         c.source_system
       FROM ${this.t.contracts()} c
       LEFT JOIN ${this.t.vendors()} v ON c.vendor_id = v.vendor_id
       LEFT JOIN (SELECT DISTINCT region_id, region_name FROM ${this.t.regions()}) r
         ON c.region_id = r.region_id
       WHERE c.contract_id = ${this.sqlNullable(contractId)}
       LIMIT 1`,
      [],
      oboToken,
    );
    return rows[0];
  }

  async getRoles(oboToken?: string) {
    const rows = await this.query(
      `SELECT role_id, role_name, display_name, description, permissions_json, is_active, created_at
       FROM ${this.t.roles()}
       WHERE COALESCE(is_active, true) = true
       ORDER BY role_id ASC`,
      [],
      oboToken,
    );
    return rows.map((r: any) => {
      let permissions: string[] = [];
      try {
        permissions = r.permissions_json ? JSON.parse(r.permissions_json) : [];
      } catch {
        permissions = [];
      }
      return {
        roleId: r.role_id,
        roleName: r.role_name,
        displayName: r.display_name,
        description: r.description,
        permissions,
        isActive: r.is_active,
      };
    });
  }

  async getOwners(oboToken?: string) {
    return this.query(
      `SELECT
         u.user_id AS owner_id,
         u.full_name AS name,
         COALESCE(t.team_name, 'General Ops') AS team,
         COALESCE(t.specialty, 'Maintenance') AS specialty,
         u.region_scope AS region,
         u.email,
         u.role_id,
         COALESCE(rl.role_name, 'REQUESTER') AS role,
         rl.display_name AS role_display_name,
         u.team_id,
         COALESCE(oc.open_cases, 0) AS active_load,
         COALESCE(oc.open_cases, 0) AS open_cases
       FROM ${this.t.users()} u
       LEFT JOIN ${this.t.roles()} rl ON u.role_id = rl.role_id
       LEFT JOIN ${this.t.teams()} t ON u.team_id = t.team_id
       LEFT JOIN (
         SELECT assigned_owner_id, COUNT(*) AS open_cases
         FROM ${this.t.obligations()}
         WHERE status NOT IN ('COMPLETED', 'REJECTED')
         GROUP BY assigned_owner_id
       ) oc ON u.user_id = oc.assigned_owner_id
       ORDER BY u.user_id ASC`,
      [],
      oboToken,
    );
  }

  async getPolicies(oboToken?: string) {
    if (this.policiesCache && this.policiesCache.expiresAt > Date.now()) {
      return this.policiesCache.data;
    }
    const rows = await this.query(
      `SELECT policy_id, category, title, approved_guidance, default_sla_days, keywords_json, version, is_active, effective_from
       FROM ${this.t.policies()}
       WHERE COALESCE(is_active, true) = true
       ORDER BY policy_id ASC`,
      [],
      oboToken,
    );
    const mapped = rows.map((p: any) => {
      let keywords: string[] = [];
      try {
        keywords = p.keywords_json ? JSON.parse(p.keywords_json) : [];
      } catch {
        keywords = [];
      }
      return {
        policyId: p.policy_id,
        category: p.category,
        title: p.title,
        approvedGuidance: p.approved_guidance,
        defaultSlaDays: Number(p.default_sla_days || 14),
        keywords,
        version: p.version || 'v1.0',
      };
    });
    this.policiesCache = { data: mapped, expiresAt: Date.now() + 5 * 60_000 };
    return mapped;
  }

  async getVendors(oboToken?: string) {
    return this.query(
      `SELECT * FROM ${this.t.vendors()} ORDER BY vendor_id ASC`,
      [],
      oboToken,
    );
  }

  async getAssets(oboToken?: string) {
    return this.query(
      `SELECT a.*, COALESCE(r.region_name, a.region_id) AS region_name
       FROM ${this.t.assets()} a
       LEFT JOIN (SELECT DISTINCT region_id, region_name FROM ${this.t.regions()}) r
         ON a.region_id = r.region_id
       ORDER BY a.asset_id ASC`,
      [],
      oboToken,
    );
  }
}
