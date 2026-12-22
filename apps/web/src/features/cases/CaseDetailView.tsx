import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Sparkles,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Play,
  Flag,
  BookOpen,
  History,
  AlertTriangle,
  Lock,
} from 'lucide-react';
import { ActiveUser, ObligationCase, OwnerRef } from '../../types';
import {
  AlertBanner,
  CaseDetailSectionsSkeleton,
  RiskBadge,
  StatusBadge,
} from '../../components/common';
import { api } from '../../services/api';

export const CaseDetailView: React.FC<{
  user: ActiveUser;
  item: ObligationCase;
  owners: OwnerRef[];
  detailLoading?: boolean;
  onBack: () => void;
  onUpdated: (updated: ObligationCase) => void;
}> = ({ user, item, owners, detailLoading = false, onBack, onUpdated }) => {
  const [ownerOverride, setOwnerOverride] = useState(item.assignedOwnerId || '');
  const [dueDateOverride, setDueDateOverride] = useState(item.dueDate);

  useEffect(() => {
    setOwnerOverride(item.assignedOwnerId || '');
    setDueDateOverride(item.dueDate);
  }, [item.caseId, item.assignedOwnerId, item.dueDate]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const handleTransition = async (targetStatus: string) => {
    setActionError(null);
    setActionSuccess(null);
    setBusy(true);
    try {
      const updated = await api.transitionCase(user, item.caseId, {
        targetStatus,
        comment: comment.trim() || undefined,
        assignedOwnerId: ownerOverride || undefined,
        dueDate: dueDateOverride !== item.dueDate ? dueDateOverride : undefined,
      });
      setActionSuccess(`Status transitioned to ${targetStatus.replace('_', ' ')} and logged in audit trail.`);
      setComment('');
      onUpdated(updated);
    } catch (err: any) {
      setActionError(err.message || 'Transition failed.');
    } finally {
      setBusy(false);
    }
  };

  const canApproveOrReject =
    item.status === 'PENDING_APPROVAL' && user.role === 'APPROVER';
  const canStart = item.status === 'APPROVED' && user.role === 'APPROVER';
  const canComplete =
    (item.status === 'IN_PROGRESS' || item.status === 'APPROVED') &&
    user.role === 'APPROVER';

  const stages = ['SUBMITTED', 'PENDING_APPROVAL', 'APPROVED', 'IN_PROGRESS', 'COMPLETED'];
  const currentIdx = item.status === 'REJECTED' ? -1 : stages.indexOf(item.status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-brand-700"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Queue
        </button>
        <div className="flex items-center gap-2">
          <StatusBadge status={item.status} size="md" />
          <RiskBadge band={item.riskBand} score={item.riskScore} showScoreSuffix />
        </div>
      </div>

      {/* Header card */}
      <div className="card p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="max-w-3xl min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 font-mono">
              <span>{item.caseId}</span>
              <span>•</span>
              <span>{item.contractId}</span>
              <span>•</span>
              <span>{item.region}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 mt-1 break-words">{item.extractedSummary}</h2>
            <p className="text-sm text-slate-600 mt-2 bg-slate-50 border border-slate-200 rounded-lg p-3 break-words">
              <strong className="text-slate-700">Original Clause:</strong> {item.rawText}
            </p>
          </div>
          <div className="text-left sm:text-right text-xs space-y-1 shrink-0 border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
            <div className="text-slate-500">Vendor</div>
            <div className="font-semibold text-slate-900 text-sm">{item.vendorName}</div>
            <div className="text-slate-500 pt-1">SLA Penalty Exposure</div>
            <div className="font-bold text-red-600 text-sm">
              ${item.slaPenaltyUsd?.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Stepper */}
        <div className="mt-6 pt-5 border-t border-slate-100">
          {item.status === 'REJECTED' ? (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800 flex items-center gap-2">
              <XCircle className="w-5 h-5 text-red-600 shrink-0" />
              <span>
                <strong>Rejected by {item.approvedBy || 'Approver'}:</strong>{' '}
                {item.approvalComment || 'Requires resubmission.'}
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 overflow-x-auto">
              {stages.map((st, idx) => {
                const done = currentIdx >= idx;
                return (
                  <React.Fragment key={st}>
                    <div className="flex items-center gap-2 shrink-0">
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                          done ? 'bg-brand-600 text-white' : 'bg-slate-200 text-slate-500'
                        }`}
                      >
                        {done ? '✓' : idx + 1}
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          done ? 'text-slate-900' : 'text-slate-400'
                        }`}
                      >
                        {st.replace('_', ' ')}
                      </span>
                    </div>
                    {idx < stages.length - 1 && (
                      <div
                        className={`h-0.5 flex-1 min-w-[20px] ${
                          currentIdx > idx ? 'bg-brand-600' : 'bg-slate-200'
                        }`}
                      />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Main 2-column grid (skeleton shown immediately while Databricks detail loads) */}
      {detailLoading && !item.aiProposal && !item.riskAssessment ? (
        <CaseDetailSectionsSkeleton />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* AI Proposal + Retrieved Context */}
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-brand-600" /> AI Extraction & Proposed Step
            </h3>
            <span className="text-[11px] font-mono bg-blue-50 text-brand-700 px-2 py-0.5 rounded">
              {item.aiProposal?.provider || 'ai-engine'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
              <div className="text-slate-500">Classified Category</div>
              <div className="font-semibold text-slate-900 mt-0.5">{item.category}</div>
            </div>
            <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
              <div className="text-slate-500">Recurrence</div>
              <div className="font-semibold text-slate-900 mt-0.5">{item.recurrence}</div>
            </div>
            <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
              <div className="text-slate-500">Proposed Owner</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {item.ownerName} ({item.ownerTeam})
              </div>
            </div>
            <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
              <div className="text-slate-500">Due Date</div>
              <div className={`font-semibold mt-0.5 flex items-center gap-1 ${item.isOverdue ? 'text-red-600' : 'text-slate-900'}`}>
                {item.isOverdue && <AlertTriangle className="w-3.5 h-3.5" />}
                {item.dueDate}
              </div>
            </div>
          </div>

          <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-950">
            <div className="font-semibold mb-1">AI Suggested Next Step (Advisory Only)</div>
            {item.aiProposal?.suggestedNextStep || 'Submit for human Contract Manager review.'}
          </div>

          <div className="text-xs">
            <div className="font-semibold text-slate-700 mb-1">Required Evidence for Closure</div>
            <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 text-slate-700">
              {item.evidenceRequired}
            </div>
          </div>

          {item.aiProposal?.retrievedContext && item.aiProposal.retrievedContext.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-brand-600" /> Approved Policy Context Retrieved
              </div>
              {item.aiProposal.retrievedContext.map((p) => (
                <div key={p.policyId} className="p-3 bg-emerald-50/60 border border-emerald-200 rounded-lg text-xs">
                  <div className="font-semibold text-emerald-900">
                    {p.policyId}: {p.title} (SLA: {p.defaultSlaDays}d)
                  </div>
                  <p className="text-emerald-800 mt-1 leading-relaxed">{p.approvedGuidance}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Explainable DS Risk Score */}
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-orange-500" /> Explainable DS Risk & Priority Score
            </h3>
            <span className="text-[11px] font-mono bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
              {item.riskAssessment?.modelVersion || 'ds-weighted-logit-v1.0'}
            </span>
          </div>

          <div className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-center">
              <div className="text-3xl font-extrabold text-slate-900">{item.riskScore}</div>
              <div className="text-[10px] uppercase text-slate-500 font-semibold">/ 100</div>
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <RiskBadge band={item.riskBand} />
                <span className="text-xs text-slate-500">
                  Category confidence: {Math.round((item.riskAssessment?.categoryConfidence || 0.8) * 100)}%
                </span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                {item.riskAssessment?.explanation}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Signal Contribution Breakdown
            </div>
            {(item.riskAssessment?.factors || []).map((f) => (
              <div key={f.signal} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">{f.signal}</span>
                  <span className="font-bold text-slate-900">+{f.points} pts</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      f.points >= 20 ? 'bg-red-500' : f.points >= 12 ? 'bg-orange-400' : 'bg-brand-500'
                    }`}
                    style={{ width: `${Math.min(100, f.points * 3)}%` }}
                  />
                </div>
                <div className="text-[11px] text-slate-500">{f.detail}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      )}

      {/* Human Approval Gate */}
      <div className="card p-6 border-2 border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Human Approval Gate & Deterministic Transitions
            </h3>
            <p className="text-xs text-slate-500">
              Consequential state changes require role <code className="font-mono bg-slate-100 px-1 rounded">APPROVER</code>. Backend enforces RBAC and workflow rules.
            </p>
          </div>
          <span className="text-xs font-medium px-2.5 py-1 rounded bg-slate-100 text-slate-700">
            Active Role: <strong>{user.role}</strong>
          </span>
        </div>

        {actionError && (
          <AlertBanner variant="error" className="mb-4">{actionError}</AlertBanner>
        )}
        {actionSuccess && (
          <AlertBanner variant="success" className="mb-4">{actionSuccess}</AlertBanner>
        )}

        {item.status === 'PENDING_APPROVAL' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Assign / Override Owner
              </label>
              <select
                value={ownerOverride}
                onChange={(e) => setOwnerOverride(e.target.value)}
                disabled={user.role !== 'APPROVER'}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white disabled:bg-slate-100"
              >
                {owners.map((o) => (
                  <option key={o.owner_id} value={o.owner_id}>
                    {o.name} — {o.team} ({o.specialty})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Confirm / Override Due Date
              </label>
              <input
                type="date"
                value={dueDateOverride}
                onChange={(e) => setDueDateOverride(e.target.value)}
                disabled={user.role !== 'APPROVER'}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Approval / Rejection Comment
              </label>
              <input
                type="text"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                disabled={user.role !== 'APPROVER'}
                placeholder={
                  user.role === 'APPROVER'
                    ? 'Required when rejecting...'
                    : 'Read-only (Approver required)'
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          {item.status === 'PENDING_APPROVAL' && (
            <>
              <button
                disabled={busy || !canApproveOrReject}
                onClick={() => handleTransition('APPROVED')}
                title={
                  canApproveOrReject
                    ? 'Approve and assign obligation'
                    : 'Read-only access: only APPROVER can approve'
                }
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition ${
                  busy || !canApproveOrReject
                    ? 'bg-emerald-600/60 text-white cursor-not-allowed opacity-70'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                <CheckCircle2 className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
                {busy ? 'Processing...' : 'Approve & Assign'}
              </button>
              <button
                disabled={busy || !canApproveOrReject}
                onClick={() => handleTransition('REJECTED')}
                title={
                  canApproveOrReject
                    ? 'Reject obligation with reason'
                    : 'Read-only access: only APPROVER can reject'
                }
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition ${
                  busy || !canApproveOrReject
                    ? 'bg-red-600/60 text-white cursor-not-allowed opacity-70'
                    : 'bg-red-600 hover:bg-red-700 text-white'
                }`}
              >
                <XCircle className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
                {busy ? 'Processing...' : 'Reject'}
              </button>
              {!canApproveOrReject && (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <Lock className="w-3.5 h-3.5" />
                  Read-only access for <strong>{user.role}</strong> — Contract Manager (<strong>APPROVER</strong>) required to approve or reject.
                </span>
              )}
            </>
          )}

          {item.status === 'APPROVED' && (
            <>
              <button
                disabled={busy || !canStart}
                onClick={() => handleTransition('IN_PROGRESS')}
                title={canStart ? 'Move to In Progress' : 'Only APPROVER can transition status'}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition ${
                  busy || !canStart
                    ? 'bg-indigo-600/60 text-white cursor-not-allowed opacity-70'
                    : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                }`}
              >
                <Play className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
                {busy ? 'Processing...' : 'Move to In Progress'}
              </button>
              <button
                disabled={busy || !canComplete}
                onClick={() => handleTransition('COMPLETED')}
                title={canComplete ? 'Verify evidence and complete' : 'Only APPROVER can complete'}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition ${
                  busy || !canComplete
                    ? 'bg-brand-600/60 text-white cursor-not-allowed opacity-70'
                    : 'bg-brand-600 hover:bg-brand-700 text-white'
                }`}
              >
                <Flag className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
                {busy ? 'Processing...' : 'Verify Evidence & Complete'}
              </button>
            </>
          )}

          {item.status === 'IN_PROGRESS' && (
            <button
              disabled={busy || !canComplete}
              onClick={() => handleTransition('COMPLETED')}
              title={canComplete ? 'Verify evidence and complete' : 'Only APPROVER can complete'}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition ${
                busy || !canComplete
                  ? 'bg-brand-600/60 text-white cursor-not-allowed opacity-70'
                  : 'bg-brand-600 hover:bg-brand-700 text-white'
              }`}
            >
              <Flag className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
              {busy ? 'Processing...' : 'Verify Evidence & Complete'}
            </button>
          )}

          {!canApproveOrReject && !canStart && !canComplete && item.status !== 'PENDING_APPROVAL' && (
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              {item.status === 'COMPLETED' || item.status === 'REJECTED' ? (
                `Case is in terminal state '${item.status}'.`
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" /> Read-only access for <strong>{user.role}</strong> — switch to <strong>APPROVER</strong> to advance this case.
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Audit Timeline */}
      <div className="card p-6">
        <h3 className="font-bold text-slate-900 flex items-center gap-2 mb-4">
          <History className="w-4 h-4 text-brand-600" /> Append-Only Case Audit Trail{' '}
          {!detailLoading && `(${item.auditTrail?.length || 0} events)`}
        </h3>
        {detailLoading && (!item.auditTrail || item.auditTrail.length === 0) ? (
          <div className="space-y-3 border-l-2 border-slate-200 pl-4 ml-2 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="space-y-1.5 py-1">
                <div className="h-3.5 w-60 bg-slate-200 rounded" />
                <div className="h-3 w-36 bg-slate-200 rounded" />
              </div>
            ))}
          </div>
        ) : (
        <div className="space-y-3 border-l-2 border-slate-200 pl-4 ml-2">
          {(item.auditTrail || []).map((ev) => (
            <div key={ev.eventId} className="relative pb-2">
              <span className="w-2.5 h-2.5 rounded-full bg-brand-600 absolute -left-[22px] top-1.5 ring-4 ring-white" />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-slate-800">{ev.action}</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                    {ev.actorRole}
                  </span>
                  <span className="text-slate-600">{ev.actorName}</span>
                </div>
                <span className="text-slate-400 font-mono">
                  {new Date(ev.timestamp).toLocaleString()}
                </span>
              </div>
              {(ev.oldStatus || ev.newStatus) && (
                <div className="text-xs text-slate-500 mt-1">
                  State: <code className="bg-slate-100 px-1 rounded">{ev.oldStatus || 'NEW'}</code> →{' '}
                  <code className="bg-blue-50 text-brand-700 px-1 rounded font-semibold">{ev.newStatus || 'N/A'}</code>
                </div>
              )}
              {Object.keys(ev.details || {}).length > 0 && (
                <div className="text-[11px] font-mono text-slate-500 mt-1 bg-slate-50 border border-slate-200 rounded p-2 overflow-x-auto">
                  {JSON.stringify(ev.details)}
                </div>
              )}
            </div>
          ))}
        </div>
        )}
      </div>
    </div>
  );
};
