import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import { DatabricksRepoService } from '../database/databricks-repo.service';
import { AiService } from '../ai/ai.service';
import { RiskService } from '../risk/risk.service';
import { AuditService } from '../audit/audit.service';
import { EtlService } from '../etl/etl.service';
import { CaseStatus, RequestUser } from '../common/types';
import { CreateCaseDto } from './dto/create-case.dto';
import { TransitionCaseDto } from './dto/transition-case.dto';
import { getAllowedNextStatuses, WORKFLOW_TRANSITIONS } from './workflow';

@Injectable()
export class CasesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly repo: DatabricksRepoService,
    private readonly aiService: AiService,
    private readonly riskService: RiskService,
    private readonly auditService: AuditService,
    private readonly etlService: EtlService,
  ) {}

  private get useDatabricks(): boolean {
    return (process.env.DATA_SOURCE || 'databricks').toLowerCase() === 'databricks';
  }

  async listCases(
    user: RequestUser,
    filters?: { status?: string; riskBand?: string; category?: string; search?: string },
    oboToken?: string,
  ) {
    if (this.useDatabricks) {
      const clauses: string[] = [];
      if (user.role === 'REQUESTER' && user.region && user.region !== 'ALL') {
        clauses.push(`COALESCE(r.region_name, o.region_id) = ${this.repo.sqlNullable(user.region)}`);
      }
      if (filters?.status && filters.status !== 'ALL') {
        clauses.push(`o.status = ${this.repo.sqlNullable(filters.status)}`);
      }
      if (filters?.riskBand && filters.riskBand !== 'ALL') {
        clauses.push(`o.ds_risk_band = ${this.repo.sqlNullable(filters.riskBand)}`);
      }
      if (filters?.category && filters.category !== 'ALL') {
        clauses.push(`o.category = ${this.repo.sqlNullable(filters.category)}`);
      }
      if (filters?.search && filters.search.trim()) {
        const q = this.repo.sqlNullable(`%${filters.search.trim().toLowerCase()}%`);
        clauses.push(
          `(LOWER(o.case_id) LIKE ${q} OR LOWER(COALESCE(o.extracted_summary,'')) LIKE ${q} OR LOWER(COALESCE(v.vendor_name,'')) LIKE ${q} OR LOWER(o.raw_text) LIKE ${q})`,
        );
      }
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const rows = await this.repo.query(
        `SELECT
           o.*,
           c.contract_title,
           COALESCE(v.vendor_name, c.vendor_id) AS vendor_name,
           c.asset_tier,
           CAST(COALESCE(c.sla_penalty_usd, 0) AS DOUBLE) AS sla_penalty_usd,
           COALESCE(r.region_name, o.region_id) AS region,
           u.full_name AS owner_name,
           t.team_name AS owner_team,
           u.email AS owner_email
         FROM ${this.repo.t.obligations()} o
         LEFT JOIN ${this.repo.t.contracts()} c ON o.contract_id = c.contract_id
         LEFT JOIN ${this.repo.t.vendors()} v ON c.vendor_id = v.vendor_id
         LEFT JOIN (SELECT DISTINCT region_id, region_name FROM ${this.repo.t.regions()}) r ON o.region_id = r.region_id
         LEFT JOIN ${this.repo.t.users()} u ON o.assigned_owner_id = u.user_id
         LEFT JOIN ${this.repo.t.teams()} t ON o.assigned_team_id = t.team_id
         ${whereSql}
         ORDER BY COALESCE(o.ds_risk_score, 0) DESC, o.due_date ASC`,
        [],
        oboToken,
      );
      return rows.map((row) => this.mapCase(row, user, null, null));
    }

    const clauses: string[] = [];
    const params: any[] = [];
    if (user.role === 'REQUESTER' && user.region && user.region !== 'ALL') {
      clauses.push('o.region = ?');
      params.push(user.region);
    }
    if (filters?.status && filters.status !== 'ALL') {
      clauses.push('o.status = ?');
      params.push(filters.status);
    }
    if (filters?.riskBand && filters.riskBand !== 'ALL') {
      clauses.push('o.ds_risk_band = ?');
      params.push(filters.riskBand);
    }
    if (filters?.category && filters.category !== 'ALL') {
      clauses.push('o.category = ?');
      params.push(filters.category);
    }
    if (filters?.search && filters.search.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      clauses.push(
        '(LOWER(o.case_id) LIKE ? OR LOWER(o.extracted_summary) LIKE ? OR LOWER(c.vendor_name) LIKE ? OR LOWER(o.raw_text) LIKE ?)',
      );
      params.push(q, q, q, q);
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db.all(
      `SELECT o.*, c.vendor_name, c.contract_title, c.asset_tier, c.sla_penalty_usd,
              ow.name as owner_name, ow.team as owner_team
       FROM obligations o
       LEFT JOIN contracts c ON o.contract_id = c.contract_id
       LEFT JOIN owners ow ON o.assigned_owner_id = ow.owner_id
       ${whereSql}
       ORDER BY o.ds_risk_score DESC, o.due_date ASC`,
      params,
    );
    return rows.map((r) => this.mapCase(r, user, null, null));
  }

  async getCaseDetail(caseId: string, user: RequestUser, oboToken?: string) {
    if (this.useDatabricks) {
      // Run all 5 Databricks queries in parallel for ~2x faster case detail loading
      const [caseRows, proposalRows, riskRows, approvalRows, auditTrail, allPolicies] =
        await Promise.all([
          this.repo.query(
            `SELECT
               o.*,
               c.contract_title,
               COALESCE(v.vendor_name, c.vendor_id) AS vendor_name,
               c.asset_tier,
               CAST(COALESCE(c.sla_penalty_usd, 0) AS DOUBLE) AS sla_penalty_usd,
               CAST(COALESCE(v.historical_breaches, 0) AS INT) AS historical_breaches,
               COALESCE(r.region_name, o.region_id) AS region,
               u.full_name AS owner_name,
               t.team_name AS owner_team,
               u.email AS owner_email
             FROM ${this.repo.t.obligations()} o
             LEFT JOIN ${this.repo.t.contracts()} c ON o.contract_id = c.contract_id
             LEFT JOIN ${this.repo.t.vendors()} v ON c.vendor_id = v.vendor_id
             LEFT JOIN (SELECT DISTINCT region_id, region_name FROM ${this.repo.t.regions()}) r ON o.region_id = r.region_id
             LEFT JOIN ${this.repo.t.users()} u ON o.assigned_owner_id = u.user_id
             LEFT JOIN ${this.repo.t.teams()} t ON o.assigned_team_id = t.team_id
             WHERE o.case_id = ${this.repo.sqlNullable(caseId)}
             LIMIT 1`,
            [],
            oboToken,
          ),
          this.repo.query(
            `SELECT * FROM ${this.repo.t.proposals()} WHERE case_id = ${this.repo.sqlNullable(caseId)} ORDER BY created_at DESC LIMIT 1`,
            [],
            oboToken,
          ),
          this.repo.query(
            `SELECT * FROM ${this.repo.t.assessments()} WHERE case_id = ${this.repo.sqlNullable(caseId)} ORDER BY scored_at DESC LIMIT 1`,
            [],
            oboToken,
          ),
          this.repo.query(
            `SELECT * FROM ${this.repo.t.approvals()} WHERE case_id = ${this.repo.sqlNullable(caseId)} ORDER BY decided_at DESC LIMIT 1`,
            [],
            oboToken,
          ),
          this.auditService.listByCase(caseId, oboToken),
          this.repo.getPolicies(oboToken),
        ]);

      const row = caseRows[0];
      if (!row) throw new NotFoundException(`Case '${caseId}' not found.`);

      // Still enforce row-level RBAC before returning any payload
      if (user.role === 'REQUESTER' && user.region !== 'ALL' && row.region !== user.region) {
        await this.auditService.log({
          caseId,
          actorRole: user.role,
          actorName: user.name,
          action: 'RBAC_READ_DENIED',
          details: { attemptedRegion: row.region, userRegion: user.region },
          oboToken,
        });
        throw new ForbiddenException(
          `Role '${user.role}' in region '${user.region}' cannot access records from '${row.region}'.`,
        );
      }

      const pRow = proposalRows[0];
      let aiProposal: any = null;
      if (pRow) {
        let matchedIds: string[] = [];
        try {
          matchedIds = pRow.matched_policy_ids_json ? JSON.parse(pRow.matched_policy_ids_json) : [];
        } catch {
          matchedIds = [];
        }
        aiProposal = {
          valid: true,
          provider: pRow.provider,
          summary: pRow.summary,
          category: pRow.suggested_category,
          suggestedDueDate: pRow.suggested_due_date,
          suggestedOwnerId: pRow.suggested_owner_id,
          suggestedNextStep: pRow.suggested_next_step,
          confidence: Number(pRow.confidence || 0.8),
          matchedPolicyIds: matchedIds,
          retrievedContext: allPolicies
            .filter((p) => matchedIds.includes(p.policyId))
            .map((p) => ({
              policyId: p.policyId,
              title: p.title,
              approvedGuidance: p.approvedGuidance,
              defaultSlaDays: p.defaultSlaDays,
            })),
        };
      }

      const rRow = riskRows[0];
      let riskAssessment: any = null;
      if (rRow) {
        let factors: any[] = [];
        try {
          factors = rRow.factors_json ? JSON.parse(rRow.factors_json) : [];
        } catch {
          factors = [];
        }
        riskAssessment = {
          category: rRow.category,
          categoryConfidence: Number(rRow.category_confidence || 0.8),
          riskScore: Number(rRow.risk_score || 0),
          riskBand: rRow.risk_band,
          factors,
          modelVersion: rRow.model_version,
          explanation: rRow.explanation,
        };
      }

      const latestApproval = approvalRows[0];
      if (latestApproval) {
        row.approval_comment = latestApproval.comment;
        row.approved_by = latestApproval.approver_user_id;
        row.approved_at = latestApproval.decided_at;
      }

      return {
        ...this.mapCase(row, user, aiProposal, riskAssessment),
        auditTrail,
      };
    }

    const row = this.db.get(
      `SELECT o.*, c.vendor_name, c.contract_title, c.asset_tier, c.sla_penalty_usd, c.historical_breaches,
              ow.name as owner_name, ow.team as owner_team, ow.email as owner_email
       FROM obligations o
       LEFT JOIN contracts c ON o.contract_id = c.contract_id
       LEFT JOIN owners ow ON o.assigned_owner_id = ow.owner_id
       WHERE o.case_id = ?`,
      [caseId],
    );
    if (!row) throw new NotFoundException(`Case '${caseId}' not found.`);

    if (user.role === 'REQUESTER' && user.region !== 'ALL' && row.region !== user.region) {
      await this.auditService.log({
        caseId,
        actorRole: user.role,
        actorName: user.name,
        action: 'RBAC_READ_DENIED',
        details: { attemptedRegion: row.region, userRegion: user.region },
      });
      throw new ForbiddenException(
        `Role '${user.role}' in region '${user.region}' cannot access records from '${row.region}'.`,
      );
    }

    let aiProposal: any = null;
    let riskAssessment: any = null;
    try {
      aiProposal = row.ai_proposal_json ? JSON.parse(row.ai_proposal_json) : null;
      riskAssessment = row.ds_rationale_json ? JSON.parse(row.ds_rationale_json) : null;
    } catch {
      aiProposal = null;
      riskAssessment = null;
    }
    const auditTrail = await this.auditService.listByCase(caseId);
    return {
      ...this.mapCase(row, user, aiProposal, riskAssessment),
      auditTrail,
    };
  }

  async createCase(dto: CreateCaseDto, user: RequestUser, oboToken?: string) {
    const proposal = await this.aiService.analyzeRequest({
      contractId: dto.contractId,
      rawText: dto.rawText,
      requestedDueDate: dto.requestedDueDate,
      oboToken,
    });

    if (!proposal.valid) {
      await this.auditService.log({
        caseId: null,
        actorRole: user.role,
        actorName: user.name,
        action: 'INVALID_REQUEST_BLOCKED',
        details: {
          contractId: dto.contractId,
          rawSnippet: dto.rawText.slice(0, 120),
          reason: proposal.refusalReason,
        },
        oboToken,
      });
      throw new BadRequestException({
        code: 'UNSUPPORTED_OR_INVALID_REQUEST',
        message: proposal.refusalReason,
        guidance:
          'Provide a valid active contract ID and describe a utility obligation (e.g., NERC/EPA filing, substation maintenance, SCADA patch, safety inspection, or AMI billing credit).',
      });
    }

    if (
      user.role === 'REQUESTER' &&
      user.region !== 'ALL' &&
      proposal.contractContext.region !== user.region
    ) {
      await this.auditService.log({
        caseId: null,
        actorRole: user.role,
        actorName: user.name,
        action: 'RBAC_SUBMIT_DENIED',
        details: {
          contractId: dto.contractId,
          contractRegion: proposal.contractContext.region,
          userRegion: user.region,
        },
        oboToken,
      });
      throw new ForbiddenException(
        `Requester region '${user.region}' cannot submit obligations against '${proposal.contractContext.region}' contracts. Switch to Approver or select a ${user.region} contract.`,
      );
    }

    const riskAssessment = this.riskService.scoreObligation({
      text: dto.rawText,
      categoryOverride: proposal.category,
      dueDate: proposal.suggestedDueDate,
      assetTier: proposal.contractContext.assetTier,
      slaPenaltyUsd: proposal.contractContext.slaPenaltyUsd,
      historicalBreaches: proposal.contractContext.historicalBreaches,
      recurrence: proposal.recurrence,
    });

    const caseId = `OBL-${Math.floor(2000 + Math.random() * 7999)}-${crypto.randomBytes(1).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();

    if (this.useDatabricks) {
      const s = (v: any) => this.repo.sqlNullable(v, 'STRING');
      const d = (v: any) => this.repo.sqlNullable(v, 'DATE');
      const ts = (v: any) => this.repo.sqlNullable(v, 'TIMESTAMP');
      const i = (v: any) => this.repo.sqlNullable(v, 'INT');
      const dbl = (v: any) => this.repo.sqlNullable(v, 'DOUBLE');

      const proposalId = `PRP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const assessmentId = `RSK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

      // 1. Insert obligation case
      await this.repo.query(
        `INSERT INTO ${this.repo.t.obligations()} (
          case_id, contract_id, asset_id, region_id, raw_text, extracted_summary,
          category, due_date, recurrence, evidence_required, status,
          assigned_owner_id, assigned_team_id, ds_risk_score, ds_risk_band,
          created_by_user_id, created_at, updated_at, completed_at
        ) VALUES (
          ${s(caseId)}, ${s(dto.contractId)}, ${s(null)}, ${s(proposal.regionId || 'REG-NG')},
          ${s(dto.rawText.trim())}, ${s(proposal.summary)}, ${s(proposal.category)},
          ${d(proposal.suggestedDueDate)}, ${s(proposal.recurrence)}, ${s(proposal.evidenceRequired)},
          ${s('PENDING_APPROVAL')}, ${s(proposal.suggestedOwnerId)}, ${s(proposal.suggestedTeamId || null)},
          ${i(riskAssessment.riskScore)}, ${s(riskAssessment.riskBand)},
          ${s(user.name)}, ${ts(now)}, ${ts(now)}, ${ts(null)}
        )`,
        [],
        oboToken,
      );

      // 2. Insert AI proposal record + DS risk assessment record + audit events in parallel
      await Promise.all([
        this.repo.query(
          `INSERT INTO ${this.repo.t.proposals()} (
            proposal_id, case_id, provider, model_name, summary, suggested_category,
            suggested_owner_id, suggested_due_date, suggested_next_step,
            matched_policy_ids_json, confidence, created_at
          ) VALUES (
            ${s(proposalId)}, ${s(caseId)}, ${s(proposal.provider)},
            ${s(process.env.LLM_MODEL || 'deterministic')}, ${s(proposal.summary)},
            ${s(proposal.category)}, ${s(proposal.suggestedOwnerId)},
            ${d(proposal.suggestedDueDate)}, ${s(proposal.suggestedNextStep)},
            ${s(JSON.stringify(proposal.matchedPolicyIds))}, ${dbl(proposal.confidence)}, ${ts(now)}
          )`,
          [],
          oboToken,
        ),
        this.repo.query(
          `INSERT INTO ${this.repo.t.assessments()} (
            assessment_id, case_id, model_version, category, category_confidence,
            risk_score, risk_band, factors_json, explanation, scored_at
          ) VALUES (
            ${s(assessmentId)}, ${s(caseId)}, ${s(riskAssessment.modelVersion)},
            ${s(riskAssessment.category)}, ${dbl(riskAssessment.categoryConfidence)},
            ${i(riskAssessment.riskScore)}, ${s(riskAssessment.riskBand)},
            ${s(JSON.stringify(riskAssessment.factors))}, ${s(riskAssessment.explanation)}, ${ts(now)}
          )`,
          [],
          oboToken,
        ),
        this.auditService.log({
          caseId,
          actorRole: user.role,
          actorName: user.name,
          action: 'CASE_SUBMITTED',
          oldStatus: null,
          newStatus: 'SUBMITTED',
          details: { contractId: dto.contractId, region: proposal.contractContext.region },
          oboToken,
        }),
        this.auditService.log({
          caseId,
          actorRole: 'AI_AGENT',
          actorName: proposal.provider,
          action: 'AI_PROPOSAL_GENERATED',
          oldStatus: 'SUBMITTED',
          newStatus: 'AI_ANALYZED',
          details: {
            proposalId,
            suggestedOwner: proposal.suggestedOwnerName,
            matchedPolicies: proposal.matchedPolicyIds,
            suggestedDueDate: proposal.suggestedDueDate,
            confidence: proposal.confidence,
          },
          oboToken,
        }),
        this.auditService.log({
          caseId,
          actorRole: 'SYSTEM',
          actorName: riskAssessment.modelVersion,
          action: 'DS_RISK_SCORED',
          oldStatus: 'AI_ANALYZED',
          newStatus: 'PENDING_APPROVAL',
          details: {
            assessmentId,
            riskScore: riskAssessment.riskScore,
            riskBand: riskAssessment.riskBand,
            category: riskAssessment.category,
          },
          oboToken,
        }),
      ]);

      return this.getCaseDetail(caseId, user, oboToken);
    }

    // SQLite fallback
    this.db.run(
      `INSERT INTO obligations (
        case_id, contract_id, raw_text, extracted_summary, category, due_date,
        recurrence, evidence_required, status, assigned_owner_id, ai_proposal_json,
        ds_risk_score, ds_risk_band, ds_rationale_json, created_by, created_by_role,
        region, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        caseId, dto.contractId, dto.rawText.trim(), proposal.summary, proposal.category,
        proposal.suggestedDueDate, proposal.recurrence, proposal.evidenceRequired,
        'PENDING_APPROVAL', proposal.suggestedOwnerId, JSON.stringify(proposal),
        riskAssessment.riskScore, riskAssessment.riskBand, JSON.stringify(riskAssessment),
        user.name, user.role, proposal.contractContext.region, now, now,
      ],
    );
    await this.auditService.log({
      caseId, actorRole: user.role, actorName: user.name, action: 'CASE_SUBMITTED',
      oldStatus: null, newStatus: 'SUBMITTED', details: { contractId: dto.contractId },
    });
    this.etlService.rebuildGoldKpiSnapshot();
    return this.getCaseDetail(caseId, user);
  }

  async transitionCase(caseId: string, dto: TransitionCaseDto, user: RequestUser, oboToken?: string) {
    let row: any;
    if (this.useDatabricks) {
      const rows = await this.repo.query(
        `SELECT * FROM ${this.repo.t.obligations()} WHERE case_id = ${this.repo.sqlNullable(caseId)} LIMIT 1`,
        [],
        oboToken,
      );
      row = rows[0];
    } else {
      row = this.db.get<any>(`SELECT * FROM obligations WHERE case_id = ?`, [caseId]);
    }
    if (!row) throw new NotFoundException(`Case '${caseId}' not found.`);

    const currentStatus = row.status as CaseStatus;
    const rule = WORKFLOW_TRANSITIONS[dto.targetStatus];

    if (!rule.allowedRoles.includes(user.role)) {
      await this.auditService.log({
        caseId, actorRole: user.role, actorName: user.name,
        action: 'RBAC_TRANSITION_DENIED', oldStatus: currentStatus, newStatus: dto.targetStatus,
        details: { requiredRoles: rule.allowedRoles }, oboToken,
      });
      throw new ForbiddenException(
        `Role '${user.role}' cannot transition case to '${dto.targetStatus}'. Human approval requires role: ${rule.allowedRoles.join(' or ')}.`,
      );
    }

    if (!rule.from.includes(currentStatus)) {
      throw new BadRequestException(
        `Invalid workflow transition from '${currentStatus}' to '${dto.targetStatus}'. Allowed source states: ${rule.from.join(', ')}.`,
      );
    }

    if (rule.requiresComment && (!dto.comment || dto.comment.trim().length < 5)) {
      throw new BadRequestException(
        `Rejection requires a clear reason (at least 5 characters) for the audit trail.`,
      );
    }

    const now = new Date().toISOString();
    const newOwnerId = dto.assignedOwnerId || row.assigned_owner_id;
    const newDueDate = dto.dueDate || row.due_date;
    const newCategory = dto.category || row.category;

    let newRiskScore = Number(row.ds_risk_score || 0);
    let newRiskBand = row.ds_risk_band || 'LOW';
    let rescored: any = null;

    if (dto.dueDate || dto.category) {
      const contract = this.useDatabricks
        ? await this.repo.getContractById(row.contract_id, oboToken)
        : this.db.get<any>(`SELECT * FROM contracts WHERE contract_id = ?`, [row.contract_id]);
      if (contract) {
        rescored = this.riskService.scoreObligation({
          text: row.raw_text,
          categoryOverride: newCategory,
          dueDate: newDueDate,
          assetTier: contract.asset_tier,
          slaPenaltyUsd: Number(contract.sla_penalty_usd || 0),
          historicalBreaches: Number(contract.historical_breaches || 0),
        });
        newRiskScore = rescored.riskScore;
        newRiskBand = rescored.riskBand;
      }
    }

    const isApprovalDecision = dto.targetStatus === 'APPROVED' || dto.targetStatus === 'REJECTED';
    const isCompleted = dto.targetStatus === 'COMPLETED';
    const actionMap: Record<string, string> = {
      APPROVED: 'HUMAN_APPROVED',
      REJECTED: 'HUMAN_REJECTED',
      IN_PROGRESS: 'EXECUTION_STARTED',
      COMPLETED: 'CASE_COMPLETED',
    };

    if (this.useDatabricks) {
      const s = (v: any) => this.repo.sqlNullable(v, 'STRING');
      const d = (v: any) => this.repo.sqlNullable(v, 'DATE');
      const ts = (v: any) => this.repo.sqlNullable(v, 'TIMESTAMP');
      const i = (v: any) => this.repo.sqlNullable(v, 'INT');
      const dbl = (v: any) => this.repo.sqlNullable(v, 'DOUBLE');

      await this.repo.query(
        `UPDATE ${this.repo.t.obligations()}
         SET status = ${s(dto.targetStatus)},
             assigned_owner_id = ${s(newOwnerId)},
             due_date = ${d(newDueDate)},
             category = ${s(newCategory)},
             ds_risk_score = ${i(newRiskScore)},
             ds_risk_band = ${s(newRiskBand)},
             updated_at = ${ts(now)}${isCompleted ? `, completed_at = ${ts(now)}` : ''}
         WHERE case_id = ${s(caseId)}`,
        [],
        oboToken,
      );

      const sideWrites: Promise<any>[] = [
        this.auditService.log({
          caseId, actorRole: user.role, actorName: user.name,
          action: actionMap[dto.targetStatus] || 'STATUS_CHANGED',
          oldStatus: currentStatus, newStatus: dto.targetStatus,
          details: {
            comment: dto.comment || '',
            ownerOverride: dto.assignedOwnerId !== row.assigned_owner_id ? dto.assignedOwnerId : undefined,
            dueDateOverride: dto.dueDate && dto.dueDate !== row.due_date ? dto.dueDate : undefined,
          },
          oboToken,
        }),
      ];

      if (isApprovalDecision) {
        const approvalId = `APR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
        const decision =
          dto.targetStatus === 'REJECTED'
            ? 'REJECTED'
            : dto.assignedOwnerId || dto.dueDate || dto.category
              ? 'EDITED_AND_APPROVED'
              : 'APPROVED';
        sideWrites.push(
          this.repo.query(
            `INSERT INTO ${this.repo.t.approvals()} (
              approval_id, case_id, approver_user_id, decision, comment,
              override_owner_id, override_due_date, override_category, decided_at
            ) VALUES (
              ${s(approvalId)}, ${s(caseId)}, ${s(user.name)}, ${s(decision)}, ${s(dto.comment || '')},
              ${s(dto.assignedOwnerId || null)}, ${d(dto.dueDate || null)}, ${s(dto.category || null)}, ${ts(now)}
            )`,
            [],
            oboToken,
          ),
        );
      }

      if (rescored) {
        const assessmentId = `RSK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
        sideWrites.push(
          this.repo.query(
            `INSERT INTO ${this.repo.t.assessments()} (
              assessment_id, case_id, model_version, category, category_confidence,
              risk_score, risk_band, factors_json, explanation, scored_at
            ) VALUES (
              ${s(assessmentId)}, ${s(caseId)}, ${s(rescored.modelVersion)},
              ${s(rescored.category)}, ${dbl(rescored.categoryConfidence)},
              ${i(rescored.riskScore)}, ${s(rescored.riskBand)},
              ${s(JSON.stringify(rescored.factors))}, ${s(rescored.explanation)}, ${ts(now)}
            )`,
            [],
            oboToken,
          ),
        );
      }

      await Promise.all(sideWrites);
      return this.getCaseDetail(caseId, user, oboToken);
    }

    this.db.run(
      `UPDATE obligations
       SET status = ?, assigned_owner_id = ?, due_date = ?, category = ?,
           ds_risk_score = ?, ds_risk_band = ?,
           approval_comment = COALESCE(?, approval_comment),
           approved_by = CASE WHEN ? = 1 THEN ? ELSE approved_by END,
           approved_at = CASE WHEN ? = 1 THEN ? ELSE approved_at END,
           completed_at = CASE WHEN ? = 1 THEN ? ELSE completed_at END,
           updated_at = ?
       WHERE case_id = ?`,
      [
        dto.targetStatus, newOwnerId, newDueDate, newCategory, newRiskScore, newRiskBand,
        dto.comment ?? null, isApprovalDecision ? 1 : 0, user.name,
        isApprovalDecision ? 1 : 0, now, isCompleted ? 1 : 0, now, now, caseId,
      ],
    );
    await this.auditService.log({
      caseId, actorRole: user.role, actorName: user.name,
      action: actionMap[dto.targetStatus] || 'STATUS_CHANGED',
      oldStatus: currentStatus, newStatus: dto.targetStatus,
      details: { comment: dto.comment || '' },
    });
    this.etlService.rebuildGoldKpiSnapshot();
    return this.getCaseDetail(caseId, user);
  }

  private mapCase(row: any, user: RequestUser, aiProposal: any, riskAssessment: any) {
    const today = new Date().toISOString().slice(0, 10);
    const dueStr = String(row.due_date || today).slice(0, 10);
    const isOverdue = dueStr < today && !['COMPLETED', 'REJECTED'].includes(row.status);
    const daysUntilDue = Math.ceil(
      (new Date(dueStr).getTime() - Date.now()) / (1000 * 60 * 60 * 24),
    );

    return {
      caseId: row.case_id,
      contractId: row.contract_id,
      contractTitle: row.contract_title,
      vendorName: row.vendor_name,
      assetTier: row.asset_tier,
      slaPenaltyUsd: Number(row.sla_penalty_usd || 0),
      rawText: row.raw_text,
      extractedSummary: row.extracted_summary || row.raw_text,
      category: row.category,
      dueDate: dueStr,
      daysUntilDue,
      isOverdue,
      recurrence: row.recurrence || 'One-Time',
      evidenceRequired: row.evidence_required || '',
      status: row.status,
      assignedOwnerId: row.assigned_owner_id,
      ownerName: row.owner_name,
      ownerTeam: row.owner_team,
      ownerEmail: row.owner_email,
      riskScore: Number(row.ds_risk_score || 0),
      riskBand: row.ds_risk_band || 'LOW',
      region: row.region || row.region_id,
      approvalComment: row.approval_comment || null,
      approvedBy: row.approved_by || null,
      approvedAt: row.approved_at || null,
      createdBy: row.created_by || row.created_by_user_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      completedAt: row.completed_at || null,
      allowedNextStatuses: getAllowedNextStatuses(row.status as CaseStatus, user.role),
      ...(aiProposal ? { aiProposal } : {}),
      ...(riskAssessment ? { riskAssessment } : {}),
    };
  }
}
