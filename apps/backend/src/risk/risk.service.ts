import { Injectable } from '@nestjs/common';
import {
  ObligationCategory,
  RiskAssessment,
  RiskBand,
  RiskFactor,
} from '../common/types';

interface CategoryLexicon {
  category: ObligationCategory;
  terms: { term: string; weight: number }[];
}

const CATEGORY_LEXICONS: CategoryLexicon[] = [
  {
    category: 'Cybersecurity',
    terms: [
      { term: 'scada', weight: 4 },
      { term: 'cyber', weight: 3.5 },
      { term: 'soc 2', weight: 4 },
      { term: 'soc2', weight: 4 },
      { term: 'patch', weight: 3 },
      { term: 'vulnerability', weight: 3.5 },
      { term: 'penetration', weight: 3.5 },
      { term: 'firewall', weight: 3 },
      { term: 'encryption', weight: 3 },
      { term: 'rtu', weight: 3 },
      { term: 'snmp', weight: 3 },
      { term: 'vpn', weight: 2.5 },
      { term: 'incident notification', weight: 3 },
      { term: 'ot ', weight: 2 },
    ],
  },
  {
    category: 'Regulatory',
    terms: [
      { term: 'nerc', weight: 4 },
      { term: 'ferc', weight: 4 },
      { term: 'puc', weight: 4 },
      { term: 'epa', weight: 3.5 },
      { term: 'regulatory', weight: 3.5 },
      { term: 'statutory', weight: 3.5 },
      { term: 'attestation', weight: 3 },
      { term: 'filing', weight: 3 },
      { term: 'emissions', weight: 3 },
      { term: 'saidi', weight: 3.5 },
      { term: 'saifi', weight: 3.5 },
      { term: 'spcc', weight: 3 },
      { term: 'audit', weight: 2 },
    ],
  },
  {
    category: 'Safety',
    terms: [
      { term: 'safety', weight: 3.5 },
      { term: 'ehs', weight: 4 },
      { term: 'arc-flash', weight: 4 },
      { term: 'osha', weight: 4 },
      { term: 'loto', weight: 4 },
      { term: 'lockout', weight: 3.5 },
      { term: 'vegetation', weight: 3 },
      { term: 'energized', weight: 3 },
      { term: 'storm', weight: 3 },
      { term: 'hurricane', weight: 3 },
      { term: 'grounding', weight: 3 },
      { term: 'herbicide', weight: 3 },
      { term: 'hazard', weight: 3 },
    ],
  },
  {
    category: 'Billing',
    terms: [
      { term: 'invoice', weight: 4 },
      { term: 'credit', weight: 3 },
      { term: 'rebate', weight: 4 },
      { term: 'tariff', weight: 4 },
      { term: 'ami', weight: 3 },
      { term: 'smart meter', weight: 3.5 },
      { term: 'reconcil', weight: 3.5 },
      { term: 'true-up', weight: 3.5 },
      { term: 'payment', weight: 3 },
      { term: 'penalty credit', weight: 4 },
      { term: 'firmware', weight: 2 },
    ],
  },
  {
    category: 'Maintenance',
    terms: [
      { term: 'transformer', weight: 3.5 },
      { term: 'substation', weight: 2.5 },
      { term: 'relay', weight: 3.5 },
      { term: 'breaker', weight: 3.5 },
      { term: 'pole', weight: 3 },
      { term: 'thermography', weight: 3.5 },
      { term: 'dga', weight: 4 },
      { term: 'oil testing', weight: 3.5 },
      { term: 'conductor', weight: 3.5 },
      { term: 'insulator', weight: 3.5 },
      { term: 'arrester', weight: 3.5 },
      { term: 'generator', weight: 3 },
      { term: 'maintenance', weight: 3 },
      { term: 'calibration', weight: 3 },
      { term: 'busbar', weight: 3 },
    ],
  },
];

const CATEGORY_BASE_RISK: Record<ObligationCategory, number> = {
  Cybersecurity: 24,
  Regulatory: 22,
  Safety: 22,
  Maintenance: 14,
  Billing: 9,
};

@Injectable()
export class RiskService {
  private readonly modelVersion = 'ds-weighted-logit-v1.0';

  classify(text: string): { category: ObligationCategory; confidence: number } {
    const normalized = text.toLowerCase();
    const scores = CATEGORY_LEXICONS.map((lex) => {
      const score = lex.terms.reduce(
        (acc, t) => (normalized.includes(t.term) ? acc + t.weight : acc),
        0,
      );
      return { category: lex.category, score };
    });

    scores.sort((a, b) => b.score - a.score);
    const top = scores[0];
    const total = scores.reduce((acc, s) => acc + s.score, 0);

    if (top.score === 0) {
      return { category: 'Maintenance', confidence: 0.45 };
    }

    const confidence = Math.min(0.97, Math.max(0.55, Number((top.score / Math.max(total, 1)).toFixed(2))));
    return { category: top.category, confidence };
  }

  scoreObligation(input: {
    text: string;
    categoryOverride?: ObligationCategory;
    dueDate: string;
    assetTier: string;
    slaPenaltyUsd: number;
    historicalBreaches: number;
    recurrence?: string;
  }): RiskAssessment {
    const clf = this.classify(input.text);
    const category = input.categoryOverride ?? clf.category;
    const factors: RiskFactor[] = [];

    // 1. Category base criticality
    const catPts = CATEGORY_BASE_RISK[category] ?? 12;
    factors.push({
      signal: 'Obligation Category Criticality',
      points: catPts,
      detail: `${category} obligations carry a base utility exposure of +${catPts} pts.`,
    });

    // 2. Asset Tier
    const isTier1 = input.assetTier.toLowerCase().includes('tier-1');
    const tierPts = isTier1 ? 22 : 8;
    factors.push({
      signal: 'Grid Asset Tier',
      points: tierPts,
      detail: `${input.assetTier} asset classification adds +${tierPts} pts.`,
    });

    // 3. Due date urgency
    const dueMs = new Date(input.dueDate).getTime();
    const nowMs = Date.now();
    const daysUntilDue = Math.ceil((dueMs - nowMs) / (1000 * 60 * 60 * 24));
    let urgencyPts = 4;
    let urgencyLabel = `Due in ${daysUntilDue} days (normal buffer).`;
    if (daysUntilDue < 0) {
      urgencyPts = 28;
      urgencyLabel = `Overdue by ${Math.abs(daysUntilDue)} day(s) — immediate escalation signal.`;
    } else if (daysUntilDue <= 3) {
      urgencyPts = 24;
      urgencyLabel = `Due in ${daysUntilDue} day(s) — critical 72h SLA window.`;
    } else if (daysUntilDue <= 7) {
      urgencyPts = 16;
      urgencyLabel = `Due in ${daysUntilDue} day(s) — tight 1-week window.`;
    } else if (daysUntilDue <= 14) {
      urgencyPts = 10;
      urgencyLabel = `Due in ${daysUntilDue} day(s) — moderate urgency.`;
    }
    factors.push({
      signal: 'Due Date Proximity',
      points: urgencyPts,
      detail: urgencyLabel,
    });

    // 4. Financial SLA Penalty Exposure
    let penaltyPts = 3;
    if (input.slaPenaltyUsd >= 100000) penaltyPts = 16;
    else if (input.slaPenaltyUsd >= 60000) penaltyPts = 11;
    else if (input.slaPenaltyUsd >= 30000) penaltyPts = 7;
    factors.push({
      signal: 'Financial SLA Penalty',
      points: penaltyPts,
      detail: `Max contract penalty $${input.slaPenaltyUsd.toLocaleString()} adds +${penaltyPts} pts.`,
    });

    // 5. Historical vendor breach rate
    const breachPts = Math.min(12, input.historicalBreaches * 4);
    factors.push({
      signal: 'Vendor Breach History',
      points: breachPts,
      detail:
        input.historicalBreaches > 0
          ? `${input.historicalBreaches} prior SLA breach(es) recorded for vendor (+${breachPts} pts).`
          : 'Clean vendor compliance history (+0 pts).',
    });

    // 6. Optional urgency keyword bonus
    const lower = input.text.toLowerCase();
    if (
      lower.includes('emergency') ||
      lower.includes('critical') ||
      lower.includes('statutory') ||
      lower.includes('hospital')
    ) {
      factors.push({
        signal: 'High-Severity Language Signal',
        points: 6,
        detail: 'Detected critical/emergency/statutory language in clause (+6 pts).',
      });
    }

    const rawSum = factors.reduce((acc, f) => acc + f.points, 0);
    const riskScore = Math.max(5, Math.min(100, Math.round(rawSum)));

    let riskBand: RiskBand = 'LOW';
    if (riskScore >= 80) riskBand = 'CRITICAL';
    else if (riskScore >= 60) riskBand = 'HIGH';
    else if (riskScore >= 38) riskBand = 'MEDIUM';

    const topSignals = [...factors]
      .sort((a, b) => b.points - a.points)
      .slice(0, 3)
      .map((f) => `${f.signal} (+${f.points})`)
      .join(', ');

    return {
      category,
      categoryConfidence: clf.confidence,
      riskScore,
      riskBand,
      factors,
      modelVersion: this.modelVersion,
      explanation: `${riskBand} risk (${riskScore}/100) driven primarily by ${topSignals}.`,
    };
  }
}
