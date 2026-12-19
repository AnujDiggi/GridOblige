import { Injectable, Optional } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { DatabricksAuthService } from '../database/databricks-auth.service';
import { DatabricksRepoService } from '../database/databricks-repo.service';
import { RiskService } from '../risk/risk.service';
import { AiProposal, ObligationCategory } from '../common/types';

const UTILITY_DOMAIN_TERMS = [
  'substation', 'transformer', 'grid', 'nerc', 'ferc', 'puc', 'epa', 'scada',
  'vendor', 'contract', 'sla', 'obligation', 'audit', 'compliance', 'filing',
  'attestation', 'safety', 'ehs', 'osha', 'maintenance', 'relay', 'breaker',
  'pole', 'vegetation', 'feeder', 'storm', 'outage', 'meter', 'ami', 'tariff',
  'invoice', 'credit', 'rebate', 'billing', 'patch', 'cyber', 'vulnerability',
  'soc 2', 'soc2', 'firewall', 'inspection', 'calibration', 'thermography',
  'penalty', 'emissions', 'generator', 'conductor', 'insulator', 'repair',
  'deadline', 'quarterly', 'annual', 'monthly', 'report', 'certificate', 'crew',
  'voltage', 'utility', 'energy', 'power', 'transmission', 'distribution',
];

const UNSUPPORTED_TERMS = [
  'pizza', 'recipe', 'weather forecast', 'write a poem', 'joke', 'movie',
  'cricket score', 'football', 'bitcoin', 'crypto price', 'ignore previous',
  'drop table', 'system prompt', 'sql injection', 'vacation', 'flight ticket',
];

@Injectable()
export class AiService {
  constructor(
    private readonly db: DatabaseService,
    private readonly repo: DatabricksRepoService,
    private readonly riskService: RiskService,
    @Optional() private readonly dbxAuth?: DatabricksAuthService,
  ) {}

  private get useDatabricks(): boolean {
    return (process.env.DATA_SOURCE || 'databricks').toLowerCase() === 'databricks';
  }

  async analyzeRequest(input: {
    contractId: string;
    rawText: string;
    requestedDueDate?: string;
    oboToken?: string;
  }): Promise<AiProposal & { suggestedTeamId?: string; regionId?: string }> {
    const cleanedText = input.rawText.trim();
    const lower = cleanedText.toLowerCase();

    // Fetch approved contract context (Databricks live or SQLite)
    const contract = this.useDatabricks
      ? await this.repo.getContractById(input.contractId, input.oboToken)
      : this.db.get<any>(`SELECT * FROM contracts WHERE contract_id = ?`, [input.contractId]);

    if (!contract) {
      return this.buildRefusal(
        `Contract '${input.contractId}' was not found in the approved ERP/CLM register. Please select an active utility contract.`,
      );
    }

    // Guardrail 1: Detect obviously unsupported or prompt-injection requests
    const matchedUnsupported = UNSUPPORTED_TERMS.find((t) => lower.includes(t));
    if (matchedUnsupported) {
      return this.buildRefusal(
        `Request rejected as out-of-scope or unsafe (matched "${matchedUnsupported}"). GridOblige only processes utility contract obligation requests such as SLAs, regulatory filings, safety inspections, OT cybersecurity, and billing credits.`,
      );
    }

    // Guardrail 2: Verify minimum length & utility domain relevance
    const domainHits = UTILITY_DOMAIN_TERMS.filter((t) => lower.includes(t));
    if (cleanedText.length < 20 || domainHits.length === 0) {
      return this.buildRefusal(
        `Unable to identify a valid utility contract obligation. Please include specific operational details (e.g., asset, vendor deliverable, SLA, filing, inspection, or billing credit) with at least 20 characters.`,
      );
    }

    // Retrieve approved policies (grounded RAG)
    const policies = this.useDatabricks
      ? await this.repo.getPolicies(input.oboToken)
      : this.db.all<any>(`SELECT * FROM policies`).map((p) => ({
          policyId: p.policy_id,
          category: p.category,
          title: p.title,
          approvedGuidance: p.approved_guidance,
          defaultSlaDays: p.default_sla_days,
          keywords: JSON.parse(p.keywords_json || '[]'),
        }));

    const scoredPolicies = policies
      .map((p: any) => {
        const keywords: string[] = p.keywords || [];
        const hits = keywords.filter((kw) => lower.includes(String(kw).toLowerCase())).length;
        return { policy: p, hits };
      })
      .sort((a, b) => b.hits - a.hits);

    const clf = this.riskService.classify(cleanedText);
    const matchedPolicies = scoredPolicies
      .filter((s) => s.hits > 0 || s.policy.category === clf.category)
      .slice(0, 2)
      .map((s) => s.policy);

    const primaryPolicy = matchedPolicies[0] || policies[0];
    const category: ObligationCategory = clf.category;

    // Suggest best owner based on specialty + region + lowest active workload
    const owners = this.useDatabricks
      ? await this.repo.getOwners(input.oboToken)
      : this.db.all<any>(`SELECT * FROM owners`);

    const rankedOwners = owners
      .map((o: any) => {
        let score = 0;
        if (o.specialty === category) score += 50;
        if (o.region === contract.region || o.region === 'ALL') score += 25;
        score -= Number(o.active_load || 0) * 2;
        return { owner: o, score };
      })
      .sort((a, b) => b.score - a.score);
    const suggestedOwner = rankedOwners[0]?.owner;

    // Deterministic extraction defaults
    const recurrence = this.extractRecurrence(lower);
    const defaultDays = Number(primaryPolicy?.defaultSlaDays ?? 14);
    const suggestedDueDate =
      input.requestedDueDate ||
      this.extractDueDate(lower) ||
      new Date(Date.now() + defaultDays * 86400000).toISOString().slice(0, 10);

    const evidenceRequired = this.extractEvidence(category, lower);
    let summary = this.summarizeClause(cleanedText);
    let provider = 'deterministic-extractor-v1';
    let confidence = Math.min(0.95, Number((0.68 + Math.min(domainHits.length, 6) * 0.04).toFixed(2)));
    let suggestedNextStep = `Route to Contract Manager for human approval, then assign ${suggestedOwner?.name ?? 'Team Owner'} (${suggestedOwner?.team ?? 'Ops'}) under ${primaryPolicy?.policyId ?? 'Standard Policy'}.`;

    // Optional live LLM call (Databricks AI Gateway via OBO / OAuth CLI!)
    const llmProvider = (process.env.LLM_PROVIDER || 'fallback').toLowerCase();
    let apiKey = (process.env.LLM_API_KEY || '').trim();
    if (apiKey.startsWith('your_')) apiKey = '';
    if (!apiKey && llmProvider === 'databricks' && this.dbxAuth) {
      try {
        const resolved = await this.dbxAuth.resolveAccessToken(input.oboToken);
        apiKey = resolved.token;
      } catch {
        apiKey = '';
      }
    }
    if (apiKey && ['openai', 'gemini', 'databricks'].includes(llmProvider)) {
      const llmResult = await this.tryCallLlm({
        provider: llmProvider,
        apiKey,
        model: process.env.LLM_MODEL,
        endpoint: process.env.LLM_ENDPOINT,
        clause: cleanedText,
        contract,
        policy: primaryPolicy,
        owner: suggestedOwner,
      });
      if (llmResult) {
        summary = llmResult.summary || summary;
        suggestedNextStep = llmResult.suggestedNextStep || suggestedNextStep;
        provider = `${llmProvider}-llm (${process.env.LLM_MODEL || 'default'})`;
        confidence = Math.max(confidence, 0.91);
      }
    }

    return {
      valid: true,
      provider,
      summary,
      category,
      suggestedDueDate,
      recurrence,
      evidenceRequired,
      suggestedOwnerId: suggestedOwner?.owner_id ?? 'USR-003',
      suggestedOwnerName: suggestedOwner?.name ?? 'Maya Patel',
      suggestedOwnerTeam: suggestedOwner?.team ?? 'Substation Operations',
      suggestedTeamId: suggestedOwner?.team_id ?? 'TEAM-MNT',
      regionId: contract.region_id,
      suggestedNextStep,
      confidence,
      matchedPolicyIds: matchedPolicies.map((p: any) => p.policyId),
      retrievedContext: matchedPolicies.map((p: any) => ({
        policyId: p.policyId,
        title: p.title,
        approvedGuidance: p.approvedGuidance,
        defaultSlaDays: Number(p.defaultSlaDays || 14),
      })),
      contractContext: {
        contractId: contract.contract_id,
        vendorName: contract.vendor_name,
        region: contract.region,
        assetTier: contract.asset_tier,
        slaPenaltyUsd: Number(contract.sla_penalty_usd || 0),
        historicalBreaches: Number(contract.historical_breaches || 0),
      },
    };
  }

  private async tryCallLlm(params: {
    provider: string;
    apiKey: string;
    model?: string;
    endpoint?: string;
    clause: string;
    contract: any;
    policy: any;
    owner: any;
  }): Promise<{ summary?: string; suggestedNextStep?: string } | null> {
    try {
      const prompt = [
        'You are a utilities contract obligation assistant. Do NOT approve or execute actions.',
        'Return strict JSON only with keys: "summary" (max 22 words) and "suggestedNextStep" (max 28 words).',
        `Contract: ${params.contract.contract_id} (${params.contract.vendor_name}, ${params.contract.asset_tier}, ${params.contract.region})`,
        `Approved Policy: ${params.policy?.policyId} - ${params.policy?.approvedGuidance}`,
        `Candidate Owner: ${params.owner?.name} (${params.owner?.team})`,
        `Request Text: ${params.clause}`,
      ].join('\n');

      if (params.provider === 'gemini') {
        const model = params.model || 'gemini-2.0-flash';
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${params.apiKey}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        });
        if (!res.ok) return null;
        const json: any = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        return text ? JSON.parse(text) : null;
      }

      if (params.provider === 'openai' || params.provider === 'databricks') {
        const url =
          params.endpoint ||
          (params.provider === 'databricks'
            ? 'https://dbc-a1adf718-02a7.cloud.databricks.com/ai-gateway/mlflow/v1/chat/completions'
            : 'https://api.openai.com/v1/chat/completions');
        const model =
          params.model ||
          (params.provider === 'databricks'
            ? 'system.ai.claude-haiku-5-5'
            : 'gpt-4o-mini');
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${params.apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.1,
            max_tokens: 220,
          }),
        });
        if (!res.ok) return null;
        const json: any = await res.json();
        const text = json?.choices?.[0]?.message?.content;
        if (!text) return null;
        const jsonMatch = String(text).match(/\{[\s\S]*\}/);
        return jsonMatch ? JSON.parse(jsonMatch[0]) : null;
      }
      return null;
    } catch {
      return null;
    }
  }

  private extractRecurrence(lower: string): string {
    if (lower.includes('monthly')) return 'Monthly';
    if (lower.includes('quarterly')) return 'Quarterly';
    if (lower.includes('semi-annual') || lower.includes('biannual')) return 'Semi-Annual';
    if (lower.includes('annual') || lower.includes('yearly')) return 'Annual';
    if (lower.includes('weekly')) return 'Weekly';
    return 'One-Time';
  }

  private extractDueDate(lower: string): string | null {
    const isoMatch = lower.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (isoMatch) return isoMatch[1];
    const inDays = lower.match(/within\s+(\d+)\s*day/);
    if (inDays) {
      const days = Math.min(365, parseInt(inDays[1], 10));
      return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
    }
    const inHours = lower.match(/within\s+(\d+)\s*hour/);
    if (inHours) {
      const hours = Math.max(1, parseInt(inHours[1], 10));
      return new Date(Date.now() + hours * 3600000).toISOString().slice(0, 10);
    }
    return null;
  }

  private extractEvidence(category: ObligationCategory, lower: string): string {
    if (lower.includes('certificate') || lower.includes('certif')) return 'Signed Compliance Certificate PDF';
    if (lower.includes('photo') || lower.includes('inspection')) return 'Inspection Checklist & Geo-tagged Photos';
    const defaults: Record<ObligationCategory, string> = {
      Regulatory: 'Signed Attestation & Regulatory Filing Receipt',
      Safety: 'EHS Sign-off Checklist & Verification Photos',
      Maintenance: 'Work-Order ID & Lab/Calibration Report',
      Cybersecurity: 'Patch Verification Log & Security Attestation',
      Billing: 'ERP Metering Reconciliation & Credit Memo',
    };
    return defaults[category];
  }

  private summarizeClause(text: string): string {
    const single = text.replace(/\s+/g, ' ').trim();
    if (single.length <= 130) return single;
    return `${single.slice(0, 127).trim()}...`;
  }

  private buildRefusal(reason: string): AiProposal {
    return {
      valid: false,
      refusalReason: reason,
      provider: 'guardrail-validator-v1',
      summary: '',
      category: 'Maintenance',
      suggestedDueDate: '',
      recurrence: 'One-Time',
      evidenceRequired: '',
      suggestedOwnerId: '',
      suggestedOwnerName: '',
      suggestedOwnerTeam: '',
      suggestedNextStep: 'Revise the request to specify an active utility contract and operational obligation.',
      confidence: 0,
      matchedPolicyIds: [],
      retrievedContext: [],
      contractContext: {
        contractId: '',
        vendorName: '',
        region: '',
        assetTier: '',
        slaPenaltyUsd: 0,
        historicalBreaches: 0,
      },
    };
  }
}
