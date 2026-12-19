import { CaseStatus, UserRole } from '../common/types';

export interface TransitionRule {
  from: CaseStatus[];
  allowedRoles: UserRole[];
  requiresComment?: boolean;
}

/**
 * Deterministic workflow state machine.
 * AI agents are explicitly forbidden from calling state transitions directly.
 * Consequential transitions (APPROVED, REJECTED, IN_PROGRESS, COMPLETED) require APPROVER role.
 */
export const WORKFLOW_TRANSITIONS: Record<CaseStatus, TransitionRule> = {
  SUBMITTED: { from: [], allowedRoles: ['REQUESTER', 'APPROVER'] },
  AI_ANALYZED: { from: ['SUBMITTED'], allowedRoles: ['APPROVER'] },
  PENDING_APPROVAL: { from: ['SUBMITTED', 'AI_ANALYZED'], allowedRoles: ['REQUESTER', 'APPROVER'] },
  APPROVED: { from: ['PENDING_APPROVAL'], allowedRoles: ['APPROVER'] },
  REJECTED: { from: ['PENDING_APPROVAL'], allowedRoles: ['APPROVER'], requiresComment: true },
  IN_PROGRESS: { from: ['APPROVED'], allowedRoles: ['APPROVER'] },
  COMPLETED: { from: ['IN_PROGRESS', 'APPROVED'], allowedRoles: ['APPROVER'] },
};

export function getAllowedNextStatuses(current: CaseStatus, role: UserRole): CaseStatus[] {
  return (Object.keys(WORKFLOW_TRANSITIONS) as CaseStatus[]).filter((target) => {
    const rule = WORKFLOW_TRANSITIONS[target];
    return rule.from.includes(current) && rule.allowedRoles.includes(role);
  });
}
