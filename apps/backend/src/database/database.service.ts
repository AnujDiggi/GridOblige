import { Injectable, OnModuleInit } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
// Node 22 built-in SQLite (zero native build dependencies)
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require('node:sqlite');

@Injectable()
export class DatabaseService implements OnModuleInit {
  private db: any;
  public readonly dbPath: string;

  constructor() {
    const configured = process.env.DATABASE_PATH || './data/gridoblige.db';
    this.dbPath = path.isAbsolute(configured)
      ? configured
      : path.resolve(process.cwd(), configured);
    fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  onModuleInit() {
    this.initSchema();
  }

  private initSchema() {
    this.db.exec(`
      -- ===========================
      -- ORGANIZATION & RBAC
      -- ===========================
      CREATE TABLE IF NOT EXISTS regions (
        region_id TEXT PRIMARY KEY,
        region_code TEXT NOT NULL,
        region_name TEXT NOT NULL,
        regulatory_body TEXT,
        is_active INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS teams (
        team_id TEXT PRIMARY KEY,
        team_name TEXT NOT NULL,
        specialty TEXT NOT NULL,
        region_id TEXT,
        lead_user_id TEXT,
        created_at TEXT
      );

      CREATE TABLE IF NOT EXISTS roles (
        role_id TEXT PRIMARY KEY,
        role_name TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        description TEXT,
        permissions_json TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT
      );

      CREATE TABLE IF NOT EXISTS users (
        user_id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT,
        full_name TEXT NOT NULL,
        role_id TEXT NOT NULL,
        region_scope TEXT NOT NULL,
        team_id TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT,
        FOREIGN KEY (role_id) REFERENCES roles(role_id)
      );

      -- ===========================
      -- BRONZE (raw ingest + runs)
      -- ===========================
      CREATE TABLE IF NOT EXISTS bronze_raw_ingest (
        ingest_id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        source_system TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        ingested_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS bronze_ingest_runs (
        run_id TEXT PRIMARY KEY,
        source_file TEXT NOT NULL,
        raw_count INTEGER NOT NULL,
        accepted_count INTEGER NOT NULL,
        deduped_count INTEGER NOT NULL,
        rejected_count INTEGER NOT NULL,
        notes TEXT,
        executed_at TEXT NOT NULL
      );

      -- ===========================
      -- SILVER (curated reference)
      -- ===========================
      CREATE TABLE IF NOT EXISTS vendors (
        vendor_id TEXT PRIMARY KEY,
        vendor_name TEXT NOT NULL,
        contact_email TEXT,
        tier TEXT,
        historical_breaches INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        source_system TEXT,
        updated_at TEXT
      );

      CREATE TABLE IF NOT EXISTS contracts (
        contract_id TEXT PRIMARY KEY,
        vendor_id TEXT,
        vendor_name TEXT NOT NULL,
        contract_title TEXT NOT NULL,
        region TEXT NOT NULL,
        region_id TEXT,
        asset_tier TEXT NOT NULL,
        sla_penalty_usd INTEGER NOT NULL,
        historical_breaches INTEGER NOT NULL DEFAULT 0,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        status TEXT DEFAULT 'ACTIVE',
        source_system TEXT NOT NULL,
        updated_at TEXT
      );

      CREATE TABLE IF NOT EXISTS assets (
        asset_id TEXT PRIMARY KEY,
        asset_name TEXT NOT NULL,
        asset_type TEXT NOT NULL,
        region_id TEXT,
        criticality_tier TEXT NOT NULL,
        contract_id TEXT
      );

      CREATE TABLE IF NOT EXISTS owners (
        owner_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        team TEXT NOT NULL,
        specialty TEXT NOT NULL,
        region TEXT NOT NULL,
        email TEXT NOT NULL,
        active_load INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS policies (
        policy_id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        approved_guidance TEXT NOT NULL,
        default_sla_days INTEGER NOT NULL,
        keywords_json TEXT NOT NULL,
        version TEXT DEFAULT 'v1.0',
        is_active INTEGER NOT NULL DEFAULT 1,
        effective_from TEXT,
        updated_at TEXT
      );

      -- ===========================
      -- OPERATIONAL WORKFLOW TABLES
      -- ===========================
      CREATE TABLE IF NOT EXISTS obligations (
        case_id TEXT PRIMARY KEY,
        contract_id TEXT NOT NULL,
        asset_id TEXT,
        region_id TEXT,
        raw_text TEXT NOT NULL,
        extracted_summary TEXT NOT NULL,
        category TEXT NOT NULL,
        due_date TEXT NOT NULL,
        recurrence TEXT NOT NULL DEFAULT 'One-Time',
        evidence_required TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL,
        assigned_owner_id TEXT,
        assigned_team_id TEXT,
        ai_proposal_json TEXT,
        ds_risk_score INTEGER NOT NULL DEFAULT 0,
        ds_risk_band TEXT NOT NULL DEFAULT 'LOW',
        ds_rationale_json TEXT,
        approval_comment TEXT,
        approved_by TEXT,
        approved_at TEXT,
        created_by TEXT NOT NULL,
        created_by_role TEXT NOT NULL DEFAULT 'REQUESTER',
        region TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        completed_at TEXT,
        FOREIGN KEY (contract_id) REFERENCES contracts(contract_id)
      );

      CREATE TABLE IF NOT EXISTS obligation_approvals (
        approval_id TEXT PRIMARY KEY,
        case_id TEXT NOT NULL,
        approver_user_id TEXT NOT NULL,
        decision TEXT NOT NULL,
        comment TEXT,
        override_owner_id TEXT,
        override_due_date TEXT,
        override_category TEXT,
        decided_at TEXT NOT NULL,
        FOREIGN KEY (case_id) REFERENCES obligations(case_id)
      );

      CREATE TABLE IF NOT EXISTS obligation_evidence (
        evidence_id TEXT PRIMARY KEY,
        case_id TEXT NOT NULL,
        uploaded_by_user_id TEXT NOT NULL,
        file_name TEXT NOT NULL,
        storage_url TEXT NOT NULL,
        mime_type TEXT,
        checksum TEXT,
        verified_by_user_id TEXT,
        uploaded_at TEXT NOT NULL,
        FOREIGN KEY (case_id) REFERENCES obligations(case_id)
      );

      -- ===========================
      -- AI & DS TRACEABILITY
      -- ===========================
      CREATE TABLE IF NOT EXISTS ai_proposals (
        proposal_id TEXT PRIMARY KEY,
        case_id TEXT NOT NULL,
        provider TEXT NOT NULL,
        model_name TEXT,
        summary TEXT,
        suggested_category TEXT,
        suggested_owner_id TEXT,
        suggested_due_date TEXT,
        suggested_next_step TEXT,
        matched_policy_ids_json TEXT,
        confidence REAL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (case_id) REFERENCES obligations(case_id)
      );

      CREATE TABLE IF NOT EXISTS risk_assessments (
        assessment_id TEXT PRIMARY KEY,
        case_id TEXT NOT NULL,
        model_version TEXT NOT NULL,
        category TEXT NOT NULL,
        category_confidence REAL,
        risk_score INTEGER NOT NULL,
        risk_band TEXT NOT NULL,
        factors_json TEXT,
        explanation TEXT,
        scored_at TEXT NOT NULL,
        FOREIGN KEY (case_id) REFERENCES obligations(case_id)
      );

      -- ===========================
      -- APPEND-ONLY AUDIT TRAIL
      -- ===========================
      CREATE TABLE IF NOT EXISTS audit_events (
        event_id TEXT PRIMARY KEY,
        case_id TEXT,
        actor_user_id TEXT,
        actor_role TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        action TEXT NOT NULL,
        old_status TEXT,
        new_status TEXT,
        details_json TEXT,
        ip_address TEXT,
        timestamp TEXT NOT NULL
      );

      -- ===========================
      -- GOLD (BI Summary Table + View)
      -- ===========================
      CREATE TABLE IF NOT EXISTS gold_kpi_snapshots (
        snapshot_id TEXT PRIMARY KEY,
        total_cases INTEGER NOT NULL,
        pending_approval_count INTEGER NOT NULL,
        overdue_count INTEGER NOT NULL,
        completed_count INTEGER NOT NULL,
        avg_turnaround_hours REAL NOT NULL,
        bottleneck_stage TEXT NOT NULL,
        estimated_hours_saved REAL NOT NULL,
        generated_at TEXT NOT NULL
      );

      CREATE VIEW IF NOT EXISTS gold_kpi_daily_summary AS
      SELECT
        date('now') AS snapshot_date,
        o.region AS region_name,
        o.category,
        o.status,
        COALESCE(o.ds_risk_band, 'UNSCORED') AS risk_band,
        COUNT(*) AS case_count,
        SUM(CASE WHEN o.due_date < date('now') AND o.status NOT IN ('COMPLETED', 'REJECTED') THEN 1 ELSE 0 END) AS overdue_count,
        SUM(CASE WHEN o.status NOT IN ('COMPLETED', 'REJECTED') THEN COALESCE(c.sla_penalty_usd, 0) ELSE 0 END) AS open_sla_exposure_usd
      FROM obligations o
      LEFT JOIN contracts c ON o.contract_id = c.contract_id
      GROUP BY o.region, o.category, o.status, COALESCE(o.ds_risk_band, 'UNSCORED');
    `);
  }

  listSchemaObjects(): { type: string; name: string }[] {
    return this.all<{ type: string; name: string }>(
      `SELECT type, name FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name`,
    );
  }

  all<T = any>(sql: string, params: any[] = []): T[] {
    return this.db.prepare(sql).all(...params) as T[];
  }

  get<T = any>(sql: string, params: any[] = []): T | undefined {
    return this.db.prepare(sql).get(...params) as T | undefined;
  }

  run(sql: string, params: any[] = []): { changes: number; lastInsertRowid: number | bigint } {
    return this.db.prepare(sql).run(...params);
  }

  exec(sql: string): void {
    this.db.exec(sql);
  }

  close(): void {
    this.db.close();
  }
}
