import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import { DatabricksRepoService } from '../database/databricks-repo.service';
import { UserRole } from '../common/types';

export interface AuditInput {
  caseId?: string | null;
  actorUserId?: string | null;
  actorRole: UserRole | 'SYSTEM' | 'AI_AGENT';
  actorName: string;
  action: string;
  oldStatus?: string | null;
  newStatus?: string | null;
  details?: Record<string, any>;
  oboToken?: string;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly repo: DatabricksRepoService,
  ) {}

  private get useDatabricks(): boolean {
    return (process.env.DATA_SOURCE || 'databricks').toLowerCase() === 'databricks';
  }

  async log(input: AuditInput): Promise<string> {
    const eventId = `AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const timestamp = new Date().toISOString();
    const detailsJson = JSON.stringify(input.details ?? {});

    if (this.useDatabricks) {
      try {
        const s = (v: any) => this.repo.sqlNullable(v, 'STRING');
        await this.repo.query(
          `INSERT INTO ${this.repo.t.audit()}
            (event_id, case_id, actor_user_id, actor_role, actor_name, action, old_status, new_status, details_json, ip_address, timestamp)
           VALUES (
            ${s(eventId)}, ${s(input.caseId ?? null)}, ${s(input.actorUserId ?? null)},
            ${s(input.actorRole)}, ${s(input.actorName)}, ${s(input.action)},
            ${s(input.oldStatus ?? null)}, ${s(input.newStatus ?? null)},
            ${s(detailsJson)}, ${s('localhost')}, ${this.repo.sqlNullable(timestamp, 'TIMESTAMP')}
           )`,
          [],
          input.oboToken,
        );
      } catch (err: any) {
        this.logger.error(`Failed to write audit event to Databricks: ${err.message}`);
      }
      return eventId;
    }

    this.db.run(
      `INSERT INTO audit_events
        (event_id, case_id, actor_role, actor_name, action, old_status, new_status, details_json, timestamp)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        eventId,
        input.caseId ?? null,
        input.actorRole,
        input.actorName,
        input.action,
        input.oldStatus ?? null,
        input.newStatus ?? null,
        detailsJson,
        timestamp,
      ],
    );
    return eventId;
  }

  async listByCase(caseId: string, oboToken?: string) {
    if (this.useDatabricks) {
      const rows = await this.repo.query(
        `SELECT * FROM ${this.repo.t.audit()}
         WHERE case_id = ${this.repo.sqlNullable(caseId)}
         ORDER BY timestamp ASC, event_id ASC`,
        [],
        oboToken,
      );
      return rows.map(this.mapRow);
    }
    return this.db
      .all(
        `SELECT * FROM audit_events WHERE case_id = ? ORDER BY timestamp ASC, rowid ASC`,
        [caseId],
      )
      .map(this.mapRow);
  }

  async listRecent(limit = 100, region?: string, oboToken?: string) {
    const safeLimit = Math.min(250, Math.max(1, Math.trunc(limit)));
    if (this.useDatabricks) {
      if (region && region !== 'ALL') {
        const rows = await this.repo.query(
          `SELECT a.* FROM ${this.repo.t.audit()} a
           LEFT JOIN ${this.repo.t.obligations()} o ON a.case_id = o.case_id
           LEFT JOIN (SELECT DISTINCT region_id, region_name FROM ${this.repo.t.regions()}) r ON o.region_id = r.region_id
           WHERE r.region_name = ${this.repo.sqlNullable(region)} OR a.case_id IS NULL
           ORDER BY a.timestamp DESC
           LIMIT ${safeLimit}`,
          [],
          oboToken,
        );
        return rows.map(this.mapRow);
      }
      const rows = await this.repo.query(
        `SELECT * FROM ${this.repo.t.audit()} ORDER BY timestamp DESC LIMIT ${safeLimit}`,
        [],
        oboToken,
      );
      return rows.map(this.mapRow);
    }

    if (region && region !== 'ALL') {
      return this.db
        .all(
          `SELECT a.* FROM audit_events a
           LEFT JOIN obligations o ON a.case_id = o.case_id
           WHERE o.region = ? OR a.case_id IS NULL
           ORDER BY a.timestamp DESC, a.rowid DESC
           LIMIT ?`,
          [region, safeLimit],
        )
        .map(this.mapRow);
    }
    return this.db
      .all(
        `SELECT * FROM audit_events ORDER BY timestamp DESC, rowid DESC LIMIT ?`,
        [safeLimit],
      )
      .map(this.mapRow);
  }

  private mapRow(row: any) {
    let details = {};
    try {
      details = row.details_json ? JSON.parse(row.details_json) : {};
    } catch {
      details = {};
    }
    return {
      eventId: row.event_id,
      caseId: row.case_id,
      actorRole: row.actor_role,
      actorName: row.actor_name,
      action: row.action,
      oldStatus: row.old_status,
      newStatus: row.new_status,
      details,
      timestamp: row.timestamp,
    };
  }
}
