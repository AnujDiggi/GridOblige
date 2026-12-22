export type UserRole = 'REQUESTER' | 'APPROVER' | 'AUDITOR';

export interface ActiveUser {
  role: UserRole;
  name: string;
  region: string;
  label: string;
  description: string;
}

export interface LoginIdentity {
  name: string | null;
  email: string | null;
}

export const DEMO_USERS: ActiveUser[] = [
  {
    role: 'APPROVER',
    name: 'Rina Verma (Contract Manager)',
    region: 'ALL',
    label: 'Contract Manager',
    description: 'All regions • Approve / Reject / Assign / Complete',
  },
  {
    role: 'REQUESTER',
    name: 'Jordan FieldOps',
    region: 'North Grid',
    label: 'Field Ops Requester',
    description: 'North Grid only • Submit requests • Cannot approve',
  },
  {
    role: 'AUDITOR',
    name: 'Marcus Lee (Compliance Auditor)',
    region: 'ALL',
    label: 'Compliance Auditor',
    description: 'All regions • Read-only • Full audit & BI access',
  },
];

export interface RiskFactor {
  signal: string;
  points: number;
  detail: string;
}

export interface RiskAssessment {
  category: string;
  categoryConfidence: number;
  riskScore: number;
  riskBand: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  factors: RiskFactor[];
  modelVersion: string;
  explanation: string;
}

export interface AiProposal {
  valid: boolean;
  provider: string;
  summary: string;
  category: string;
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

export interface AuditEvent {
  eventId: string;
  caseId: string | null;
  actorRole: string;
  actorName: string;
  action: string;
  oldStatus: string | null;
  newStatus: string | null;
  details: Record<string, any>;
  timestamp: string;
}

export interface ObligationCase {
  caseId: string;
  contractId: string;
  contractTitle: string;
  vendorName: string;
  assetTier: string;
  slaPenaltyUsd: number;
  rawText: string;
  extractedSummary: string;
  category: string;
  dueDate: string;
  daysUntilDue: number;
  isOverdue: boolean;
  recurrence: string;
  evidenceRequired: string;
  status: string;
  assignedOwnerId: string | null;
  ownerName: string | null;
  ownerTeam: string | null;
  ownerEmail?: string | null;
  riskScore: number;
  riskBand: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  region: string;
  approvalComment: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  allowedNextStatuses: string[];
  aiProposal?: AiProposal | null;
  riskAssessment?: RiskAssessment | null;
  auditTrail?: AuditEvent[];
}

export interface ContractRef {
  contract_id: string;
  vendor_name: string;
  contract_title: string;
  region: string;
  asset_tier: string;
  sla_penalty_usd: number;
  historical_breaches: number;
  source_system: string;
}

export interface OwnerRef {
  owner_id: string;
  name: string;
  team: string;
  specialty: string;
  region: string;
  email: string;
  role?: string;
  role_display_name?: string;
  active_load: number;
  open_cases?: number;
}

export interface DashboardMetrics {
  scope: string;
  kpis: {
    totalCases: number;
    pendingApproval: number;
    inProgress: number;
    completed: number;
    rejected: number;
    overdue: number;
    dueSoon: number;
    criticalOrHigh: number;
    avgTurnaroundHours: number;
    estimatedHoursSaved: number;
    blockedEvents: number;
    openSlaExposureUsd: number;
    topBottleneckStage: string;
    topBottleneckCount: number;
    topBottleneckAvgAgeHours: number;
  };
  charts: {
    byStatus: { name: string; count: number }[];
    byCategory: { name: string; count: number }[];
    byRiskBand: { name: string; count: number }[];
    byRegion: { region: string; total: number; pending: number; overdue: number; completed: number }[];
    bottlenecks: { stage: string; openCases: number; avgAgeHours: number }[];
  };
  governance: {
    lastSnapshot: any;
    lastEtl: any;
  };
}
