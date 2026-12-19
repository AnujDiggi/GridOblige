import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import { RiskService } from '../risk/risk.service';
import { AuditService } from '../audit/audit.service';
import { ObligationCategory } from '../common/types';

const VALID_CATEGORIES: ObligationCategory[] = [
  'Regulatory',
  'Safety',
  'Maintenance',
  'Cybersecurity',
  'Billing',
];

@Injectable()
export class EtlService {
  private readonly logger = new Logger(EtlService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly riskService: RiskService,
    private readonly auditService: AuditService,
  ) {}

  private resolveRawDir(): string {
    const candidates = [
      path.resolve(process.cwd(), 'data/raw'),
      path.resolve(process.cwd(), 'apps/backend/data/raw'),
      path.resolve(__dirname, '../../data/raw'),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    throw new Error(`Could not locate data/raw directory. Checked: ${candidates.join(', ')}`);
  }

  runFullPipeline(forceReset = false) {
    const rawDir = this.resolveRawDir();
    const now = new Date().toISOString();

    // Load Bronze JSON files
    const contracts = JSON.parse(fs.readFileSync(path.join(rawDir, 'contracts.json'), 'utf8'));
    const owners = JSON.parse(fs.readFileSync(path.join(rawDir, 'owners.json'), 'utf8'));
    const policies = JSON.parse(fs.readFileSync(path.join(rawDir, 'policies.json'), 'utf8'));
    const rawObligations = JSON.parse(
      fs.readFileSync(path.join(rawDir, 'historical_obligations.json'), 'utf8'),
    );

    if (forceReset) {
      this.db.exec('DELETE FROM audit_events; DELETE FROM obligations; DELETE FROM gold_kpi_snapshots; DELETE FROM bronze_ingest_runs;');
    }

    // 1. Silver: Reference Master Tables (idempotent upsert)
    for (const c of contracts) {
      this.db.run(
        `INSERT OR REPLACE INTO contracts
         (contract_id, vendor_name, contract_title, region, asset_tier, sla_penalty_usd, historical_breaches, start_date, end_date, source_system)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          c.contract_id.trim(),
          c.vendor_name.trim(),
          c.contract_title.trim(),
          c.region.trim(),
          c.asset_tier.trim(),
          Number(c.sla_penalty_usd),
          Number(c.historical_breaches || 0),
          c.start_date,
          c.end_date,
          c.source_system,
        ],
      );
    }

    for (const o of owners) {
      this.db.run(
        `INSERT OR REPLACE INTO owners
         (owner_id, name, team, specialty, region, email, active_load)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [o.owner_id, o.name, o.team, o.specialty, o.region, o.email, Number(o.active_load || 0)],
      );
    }

    for (const p of policies) {
      this.db.run(
        `INSERT OR REPLACE INTO policies
         (policy_id, category, title, approved_guidance, default_sla_days, keywords_json)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          p.policy_id,
          p.category,
          p.title,
          p.approved_guidance,
          Number(p.default_sla_days),
          JSON.stringify(p.keywords || []),
        ],
      );
    }

    // 2. Bronze -> Silver: Clean, Normalize, Deduplicate Historical Obligations
    const existingCount = this.db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM obligations')?.cnt ?? 0;
    let acceptedCount = 0;
    let dedupedCount = 0;
    let rejectedCount = 0;

    if (existingCount === 0 || forceReset) {
      const seenFingerprints = new Set<string>();
      const contractMap = new Map<string, any>(contracts.map((c: any) => [c.contract_id, c]));
      const ownerMap = new Map<string, any>(owners.map((o: any) => [o.owner_id, o]));

      for (const row of rawObligations) {
        const contract = contractMap.get(row.contract_id);
        if (!contract) {
          rejectedCount++;
          continue;
        }
        const cleanedText = String(row.raw_text || '').replace(/\s+/g, ' ').trim();
        const fingerprint = `${row.contract_id}|${cleanedText.toLowerCase()}`;
        if (seenFingerprints.has(fingerprint)) {
          dedupedCount++;
          continue;
        }
        seenFingerprints.add(fingerprint);

        // Normalize category casing
        const normalizedCatRaw = String(row.category || '').trim().toLowerCase();
        const matchedCat = VALID_CATEGORIES.find((c) => c.toLowerCase() === normalizedCatRaw);
        const category = matchedCat || this.riskService.classify(cleanedText).category;

        const dueDate = new Date(Date.now() + Number(row.due_offset_days) * 86400000)
          .toISOString()
          .slice(0, 10);
        const createdAt = new Date(Date.now() + Number(row.created_offset_hours) * 3600000).toISOString();
        const completedAt =
          row.completed_offset_hours !== null && row.completed_offset_hours !== undefined
            ? new Date(Date.now() + Number(row.completed_offset_hours) * 3600000).toISOString()
            : null;
        const updatedAt = completedAt || new Date(Date.now() - 4 * 3600000).toISOString();

        const assessment = this.riskService.scoreObligation({
          text: cleanedText,
          categoryOverride: category,
          dueDate,
          assetTier: contract.asset_tier,
          slaPenaltyUsd: contract.sla_penalty_usd,
          historicalBreaches: contract.historical_breaches,
          recurrence: row.recurrence,
        });

        const owner = ownerMap.get(row.assigned_owner_id);
        const matchedPolicy = policies.find((p: any) => p.category === category) || policies[0];

        const proposal = {
          valid: true,
          provider: 'etl-seeded-baseline',
          summary: cleanedText.length > 130 ? `${cleanedText.slice(0, 127).trim()}...` : cleanedText,
          category,
          suggestedDueDate: dueDate,
          recurrence: row.recurrence || 'One-Time',
          evidenceRequired: row.evidence_required || 'Verification Document',
          suggestedOwnerId: owner?.owner_id || 'OWN-01',
          suggestedOwnerName: owner?.name || 'Maya Patel',
          suggestedOwnerTeam: owner?.team || 'Substation Operations',
          suggestedNextStep: `Verify against ${matchedPolicy.policy_id} and complete approval workflow.`,
          confidence: assessment.categoryConfidence,
          matchedPolicyIds: [matchedPolicy.policy_id],
          retrievedContext: [
            {
              policyId: matchedPolicy.policy_id,
              title: matchedPolicy.title,
              approvedGuidance: matchedPolicy.approved_guidance,
              defaultSlaDays: matchedPolicy.default_sla_days,
            },
          ],
          contractContext: {
            contractId: contract.contract_id,
            vendorName: contract.vendor_name,
            region: contract.region,
            assetTier: contract.asset_tier,
            slaPenaltyUsd: contract.sla_penalty_usd,
            historicalBreaches: contract.historical_breaches,
          },
        };

        this.db.run(
          `INSERT INTO obligations (
            case_id, contract_id, raw_text, extracted_summary, category, due_date,
            recurrence, evidence_required, status, assigned_owner_id, ai_proposal_json,
            ds_risk_score, ds_risk_band, ds_rationale_json, approval_comment, approved_by,
            approved_at, created_by, created_by_role, region, created_at, updated_at, completed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            row.case_id,
            contract.contract_id,
            cleanedText,
            proposal.summary,
            category,
            dueDate,
            row.recurrence || 'One-Time',
            row.evidence_required || '',
            row.status,
            owner?.owner_id || null,
            JSON.stringify(proposal),
            assessment.riskScore,
            assessment.riskBand,
            JSON.stringify(assessment),
            row.status === 'REJECTED' ? 'Missing supporting evidence; please resubmit.' : row.status === 'APPROVED' || row.status === 'IN_PROGRESS' || row.status === 'COMPLETED' ? 'Approved against active utility policy.' : null,
            ['APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'].includes(row.status) ? 'Rina Verma (Contract Manager)' : null,
            ['APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'].includes(row.status) ? updatedAt : null,
            row.created_by,
            'REQUESTER',
            contract.region,
            createdAt,
            updatedAt,
            completedAt,
          ],
        );

        // Seed minimal audit history
        this.auditService.log({
          caseId: row.case_id,
          actorRole: 'REQUESTER',
          actorName: row.created_by,
          action: 'CASE_SUBMITTED',
          oldStatus: null,
          newStatus: 'SUBMITTED',
          details: { contractId: contract.contract_id, source: 'ERP-Bronze-Ingest' },
        });
        this.auditService.log({
          caseId: row.case_id,
          actorRole: 'AI_AGENT',
          actorName: 'GridOblige AI Engine',
          action: 'AI_AND_DS_ANALYZED',
          oldStatus: 'SUBMITTED',
          newStatus: 'PENDING_APPROVAL',
          details: {
            category,
            riskScore: assessment.riskScore,
            riskBand: assessment.riskBand,
            matchedPolicy: matchedPolicy.policy_id,
          },
        });
        if (['APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'].includes(row.status)) {
          this.auditService.log({
            caseId: row.case_id,
            actorRole: 'APPROVER',
            actorName: 'Rina Verma (Contract Manager)',
            action: row.status === 'REJECTED' ? 'HUMAN_REJECTED' : 'HUMAN_APPROVED',
            oldStatus: 'PENDING_APPROVAL',
            newStatus: row.status === 'REJECTED' ? 'REJECTED' : 'APPROVED',
            details: { note: row.status === 'REJECTED' ? 'Insufficient vendor evidence' : 'Policy verified' },
          });
        }
        if (row.status === 'COMPLETED') {
          this.auditService.log({
            caseId: row.case_id,
            actorRole: 'APPROVER',
            actorName: owner?.name || 'Ops Lead',
            action: 'CASE_COMPLETED',
            oldStatus: 'IN_PROGRESS',
            newStatus: 'COMPLETED',
            details: { evidenceVerified: true },
          });
        }

        acceptedCount++;
      }

      const runId = `ETL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      this.db.run(
        `INSERT INTO bronze_ingest_runs
         (run_id, source_file, raw_count, accepted_count, deduped_count, rejected_count, notes, executed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          runId,
          'data/raw/*.json',
          rawObligations.length,
          acceptedCount,
          dedupedCount,
          rejectedCount,
          'Whitespace trimmed, category casing normalized, duplicate contract+clause rows removed.',
          now,
        ],
      );
      this.logger.log(
        `ETL complete: ${acceptedCount} accepted, ${dedupedCount} deduped, ${rejectedCount} rejected.`,
      );
    }

    const snapshot = this.rebuildGoldKpiSnapshot();
    return {
      contracts: contracts.length,
      owners: owners.length,
      policies: policies.length,
      obligationsSeeded: acceptedCount,
      dedupedCount,
      rejectedCount,
      snapshot,
    };
  }

  rebuildGoldKpiSnapshot() {
    const today = new Date().toISOString().slice(0, 10);
    const total = this.db.get<{ c: number }>('SELECT COUNT(*) as c FROM obligations')?.c ?? 0;
    const pendingApproval =
      this.db.get<{ c: number }>(
        `SELECT COUNT(*) as c FROM obligations WHERE status = 'PENDING_APPROVAL'`,
      )?.c ?? 0;
    const completed =
      this.db.get<{ c: number }>(
        `SELECT COUNT(*) as c FROM obligations WHERE status = 'COMPLETED'`,
      )?.c ?? 0;
    const overdue =
      this.db.get<{ c: number }>(
        `SELECT COUNT(*) as c FROM obligations WHERE due_date < ? AND status NOT IN ('COMPLETED', 'REJECTED')`,
        [today],
      )?.c ?? 0;

    const turnaroundRows = this.db.all<{ created_at: string; completed_at: string }>(
      `SELECT created_at, completed_at FROM obligations WHERE completed_at IS NOT NULL`,
    );
    const avgTurnaroundHours =
      turnaroundRows.length > 0
        ? Number(
            (
              turnaroundRows.reduce(
                (acc, r) =>
                  acc +
                  (new Date(r.completed_at).getTime() - new Date(r.created_at).getTime()) /
                    3600000,
                0,
              ) / turnaroundRows.length
            ).toFixed(1),
          )
        : 0;

    const stageRow = this.db.get<{ status: string; cnt: number }>(
      `SELECT status, COUNT(*) as cnt FROM obligations
       WHERE status NOT IN ('COMPLETED', 'REJECTED')
       GROUP BY status ORDER BY cnt DESC LIMIT 1`,
    );
    const bottleneckStage = stageRow?.status || 'NONE';
    // Assumption: manual email/spreadsheet triage takes ~35 mins (0.58 hrs) per case vs ~10 mins assisted
    const estimatedHoursSaved = Number((total * 0.42).toFixed(1));

    const snapshotId = `KPI-${Date.now()}`;
    const generatedAt = new Date().toISOString();
    this.db.run(
      `INSERT INTO gold_kpi_snapshots
       (snapshot_id, total_cases, pending_approval_count, overdue_count, completed_count, avg_turnaround_hours, bottleneck_stage, estimated_hours_saved, generated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        snapshotId,
        total,
        pendingApproval,
        overdue,
        completed,
        avgTurnaroundHours,
        bottleneckStage,
        estimatedHoursSaved,
        generatedAt,
      ],
    );

    return {
      snapshotId,
      totalCases: total,
      pendingApprovalCount: pendingApproval,
      overdueCount: overdue,
      completedCount: completed,
      avgTurnaroundHours,
      bottleneckStage,
      estimatedHoursSaved,
      generatedAt,
    };
  }
}
