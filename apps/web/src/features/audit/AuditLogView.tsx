import React from 'react';
import { History, ShieldAlert } from 'lucide-react';
import { AuditEvent } from '../../types';
import { TableSkeleton } from '../../components/common';

export const AuditLogView: React.FC<{
  events: AuditEvent[];
  loading: boolean;
  onOpenCase: (caseId: string) => void;
}> = ({ events, loading, onOpenCase }) => {
  return (
    <div className="card overflow-hidden">
      <div className="p-5 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <History className="w-5 h-5 text-brand-600" /> Enterprise Audit Trail (Append-Only)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Captures user actions, AI suggestions, DS scores, guardrail refusals, RBAC denials, approvals, and state transitions.
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500">{events.length} events</span>
      </div>

      {loading && events.length === 0 ? (
        <TableSkeleton rows={6} cols={5} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left uppercase text-slate-500">
                <th className="py-2.5 px-4">Timestamp</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Actor</th>
                <th className="py-2.5 px-3">Case ID</th>
                <th className="py-2.5 px-3">Transition</th>
                <th className="py-2.5 px-4">Evidence / Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {events.map((ev) => {
                const isSecurityEvent =
                  ev.action.includes('DENIED') || ev.action.includes('BLOCKED');
                return (
                  <tr key={ev.eventId} className={isSecurityEvent ? 'bg-red-50/40' : 'hover:bg-slate-50'}>
                    <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {new Date(ev.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-mono font-semibold px-2 py-0.5 rounded ${
                          isSecurityEvent
                            ? 'bg-red-100 text-red-700'
                            : ev.action.includes('AI_') || ev.action.includes('DS_')
                              ? 'bg-blue-50 text-brand-700'
                              : ev.action.includes('APPROVED') || ev.action.includes('COMPLETED')
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {isSecurityEvent && <ShieldAlert className="w-3 h-3" />}
                        {ev.action}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="font-medium text-slate-800">{ev.actorName}</div>
                      <div className="text-[10px] text-slate-400">{ev.actorRole}</div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {ev.caseId ? (
                        <button
                          onClick={() => onOpenCase(ev.caseId!)}
                          className="font-mono font-semibold text-brand-600 hover:underline"
                        >
                          {ev.caseId}
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono text-slate-600">
                      {ev.newStatus ? `${ev.oldStatus || 'NEW'} → ${ev.newStatus}` : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 max-w-md truncate">
                      {JSON.stringify(ev.details)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
