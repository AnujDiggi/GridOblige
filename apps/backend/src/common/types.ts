export type UserRole = 'REQUESTER' | 'APPROVER' | 'AUDITOR';

export type CaseStatus =
  | 'SUBMITTED'
  | 'AI_ANALYZED'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'IN_PROGRESS'
  | 'COMPLETED';

export type ObligationCategory =
  | 'Regulatory'
  | 'Safety'
  | 'Maintenance'
  | 'Cybersecurity'
  | 'Billing';

export type RiskBand = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface RequestUser {
  role: UserRole;
  name: string;
  region: string; // 'ALL' for Approver / Auditor, specific region for Requester
}

export interface RiskFactor {
  signal: string;
  points: number;
  detail: string;
}

export interface RiskAssessment {
  category: ObligationCategory;
  categoryConfidence: number;
  riskScore: number;
  riskBand: RiskBand;
  factors: RiskFactor[];
  modelVersion: string;
  explanation: string;
}

export interface AiProposal {
  valid: boolean;
  refusalReason?: string;
  provider: string;
  summary: string;
  category: ObligationCategory;
  suggestedDueDate: string;
  recurrence: string;
  evidenceRequired: string;
  suggestedOwnerId: string;
  suggestedOwnerName: string;
  suggestedOwnerTeam: string;
  suggestedNextStep: string;
  confidence: number;
  matchedPolicyIds: string[];
  retrievedContext: {
    policyId: string;
    title: string;
    approvedGuidance: string;
    defaultSlaDays: number;
  }[];
  contractContext: {
    contractId: string;
    vendorName: string;
    region: string;
    assetTier: string;
    slaPenaltyUsd: number;
    historicalBreaches: number;
  };
}
