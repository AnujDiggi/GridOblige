import React, { useEffect, useState } from 'react';
import { Send, Sparkles, ShieldAlert, AlertCircle, CheckCircle2 } from 'lucide-react';
import { ActiveUser, ContractRef, ObligationCase } from '../../types';
import { AlertBanner } from '../../components/common';
import { api } from '../../services/api';

export const IntakeView: React.FC<{
  user: ActiveUser;
  contracts: ContractRef[];
  onCreated: (created: ObligationCase) => void;
}> = ({ user, contracts, onCreated }) => {
  const defaultContract =
    contracts.find((c) => user.region === 'ALL' || c.region === user.region)?.contract_id ||
    contracts[0]?.contract_id ||
    '';

  const [contractId, setContractId] = useState(defaultContract);

  useEffect(() => {
    const current = contracts.find((c) => c.contract_id === contractId);
    const outOfRegion =
      current &&
      user.role === 'REQUESTER' &&
      user.region !== 'ALL' &&
      current.region !== user.region;
    if ((!contractId || outOfRegion) && defaultContract) {
      setContractId(defaultContract);
    }
  }, [contractId, defaultContract, contracts, user.role, user.region]);
  const [rawText, setRawText] = useState('');
  const [requestedDueDate, setRequestedDueDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ message: string; guidance?: string; status?: number } | null>(null);

  const selectedContract = contracts.find((c) => c.contract_id === contractId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const created = await api.createCase(user, {
        contractId,
        rawText,
        requestedDueDate: requestedDueDate || undefined,
      });
      onCreated(created);
    } catch (err: any) {
      setError({
        message: err.message || 'Failed to submit obligation request.',
        guidance: err.guidance,
        status: err.status,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const isAuditor = user.role === 'AUDITOR';

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="card p-6">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Submit Contract Obligation Request
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              Enter a contract clause or operational obligation. The engine extracts structured fields, retrieves approved policy guidance, and scores risk — <strong className="text-slate-700">without auto-approving</strong>.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full bg-blue-50 text-brand-700 border border-blue-200 shrink-0">
            <Sparkles className="w-3.5 h-3.5" /> AI Suggests • Human Approves
          </span>
        </div>

        {isAuditor && (
          <AlertBanner variant="warning" className="mb-4">
            You are viewing as <strong>Compliance Auditor (Read-Only)</strong>. Form submission is disabled for this role.
          </AlertBanner>
        )}

        {contracts.length === 0 && (
          <div className="mb-4 p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 text-sm">
            No active contracts loaded yet. Configure your Databricks connection in <code className="font-mono bg-white px-1 rounded border">apps/backend/.env</code> to load live workspace tables.
          </div>
        )}

        {error && (
          <div className="mb-5 p-4 rounded-xl bg-red-50 border border-red-200 text-red-900">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-sm">
                  {error.status === 403 ? 'Role / Region Access Blocked (RBAC)' : 'Request Blocked Safely by Validator / Guardrail'}
                </div>
                <p className="text-sm text-red-800">{error.message}</p>
                {error.guidance && (
                  <p className="text-xs text-red-700 bg-white/70 border border-red-200 rounded-md px-2.5 py-1.5 mt-1">
                    <strong>How to fix:</strong> {error.guidance}
                  </p>
                )}
                <p className="text-[11px] text-red-600 pt-0.5">
                  This blocked attempt has been recorded in the append-only audit trail.
                </p>
              </div>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Active Utility Contract
              </label>
              <select
                value={contractId}
                onChange={(e) => setContractId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:opacity-60 disabled:cursor-not-allowed"
                required
                disabled={isAuditor || contracts.length === 0}
              >
                {contracts.length === 0 ? (
                  <option value="">No contracts available</option>
                ) : (
                  contracts.map((c) => {
                    const outOfRegion =
                      user.role === 'REQUESTER' &&
                      user.region !== 'ALL' &&
                      c.region !== user.region;
                    return (
                      <option
                        key={c.contract_id}
                        value={c.contract_id}
                        disabled={outOfRegion}
                      >
                        {c.contract_id} — {c.vendor_name} ({c.region} • {c.asset_tier})
                        {outOfRegion ? ' [Restricted Region]' : ''}
                      </option>
                    );
                  })
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Requested Due Date (Optional)
              </label>
              <input
                type="date"
                value={requestedDueDate}
                onChange={(e) => setRequestedDueDate(e.target.value)}
                disabled={isAuditor}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>
          </div>

          {selectedContract && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
              <div>
                <div className="text-slate-500">Region</div>
                <div className="font-semibold text-slate-900">{selectedContract.region}</div>
              </div>
              <div>
                <div className="text-slate-500">Asset Criticality</div>
                <div className="font-semibold text-slate-900">{selectedContract.asset_tier}</div>
              </div>
              <div>
                <div className="text-slate-500">Max SLA Penalty</div>
                <div className="font-semibold text-slate-900">
                  ${selectedContract.sla_penalty_usd.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Prior Vendor Breaches</div>
                <div className="font-semibold text-amber-700">
                  {selectedContract.historical_breaches}
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Contract Clause / Obligation Description
            </label>
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              rows={5}
              disabled={isAuditor}
              placeholder="Paste the contract obligation clause or operational requirement..."
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:opacity-60 disabled:cursor-not-allowed"
              required
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              All submissions enter <code className="font-mono bg-slate-100 px-1 rounded">PENDING_APPROVAL</code>
            </div>
            <button
              type="submit"
              disabled={isAuditor || submitting || !rawText.trim() || !contractId}
              className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm px-5 py-2.5 rounded-lg shadow-sm transition"
            >
              <Send className="w-4 h-4" />
              {submitting ? 'Analyzing & Scoring...' : 'Analyze & Submit Obligation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
