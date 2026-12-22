import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronRight,
  Download,
  Lock,
  Search,
  X,
} from 'lucide-react';
import { ActiveUser, ObligationCase } from '../../types';
import { RiskBadge, StatusBadge, TableSkeleton } from '../../components/common';

type SortKey = 'riskScore' | 'dueDate' | 'caseId';

export const CasesListView: React.FC<{
  user: ActiveUser;
  cases: ObligationCase[];
  loading: boolean;
  statusFilter: string;
  riskFilter: string;
  categoryFilter: string;
  search: string;
  onStatusChange: (v: string) => void;
  onRiskChange: (v: string) => void;
  onCategoryChange: (v: string) => void;
  onSearchChange: (v: string) => void;
  onSelectCase: (caseId: string) => void;
  onExportCsv: () => void;
}> = ({
  user,
  cases,
  loading,
  statusFilter,
  riskFilter,
  categoryFilter,
  search,
  onStatusChange,
  onRiskChange,
  onCategoryChange,
  onSearchChange,
  onSelectCase,
  onExportCsv,
}) => {
  const [sortKey, setSortKey] = useState<SortKey>('riskScore');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'dueDate' || key === 'caseId' ? 'asc' : 'desc');
    }
  };

  const sortedCases = useMemo(() => {
    const arr = [...cases];
    arr.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'riskScore') cmp = a.riskScore - b.riskScore;
      else if (sortKey === 'dueDate') cmp = a.dueDate.localeCompare(b.dueDate);
      else cmp = a.caseId.localeCompare(b.caseId);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return arr;
  }, [cases, sortKey, sortDir]);

  const activeChips: { label: string; clear: () => void }[] = [];
  if (statusFilter !== 'ALL') {
    activeChips.push({
      label: `Status: ${statusFilter.replace('_', ' ')}`,
      clear: () => onStatusChange('ALL'),
    });
  }
  if (riskFilter !== 'ALL') {
    activeChips.push({ label: `Risk: ${riskFilter}`, clear: () => onRiskChange('ALL') });
  }
  if (categoryFilter !== 'ALL') {
    activeChips.push({
      label: `Category: ${categoryFilter}`,
      clear: () => onCategoryChange('ALL'),
    });
  }
  if (search.trim()) {
    activeChips.push({ label: `Search: "${search.trim()}"`, clear: () => onSearchChange('') });
  }

  const clearAll = () => {
    onStatusChange('ALL');
    onRiskChange('ALL');
    onCategoryChange('ALL');
    onSearchChange('');
  };

  const SortIcon: React.FC<{ col: SortKey }> = ({ col }) => {
    if (sortKey !== col) return <ArrowUpDown className="w-3 h-3 opacity-40" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-brand-600" />
    ) : (
      <ArrowDown className="w-3 h-3 text-brand-600" />
    );
  };

  return (
    <div className="space-y-4">
      <div className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search case ID, vendor, or obligation text..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => onStatusChange(e.target.value)}
            className="text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING_APPROVAL">Pending Approval</option>
            <option value="APPROVED">Approved</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="COMPLETED">Completed</option>
            <option value="REJECTED">Rejected</option>
          </select>

          <select
            value={riskFilter}
            onChange={(e) => onRiskChange(e.target.value)}
            className="text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white"
          >
            <option value="ALL">All Risk Bands</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => onCategoryChange(e.target.value)}
            className="text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white"
          >
            <option value="ALL">All Categories</option>
            <option value="Regulatory">Regulatory</option>
            <option value="Safety">Safety</option>
            <option value="Maintenance">Maintenance</option>
            <option value="Cybersecurity">Cybersecurity</option>
            <option value="Billing">Billing</option>
          </select>

          <button
            onClick={onExportCsv}
            disabled={sortedCases.length === 0}
            className="inline-flex items-center gap-1.5 text-xs font-semibold border border-slate-300 hover:bg-slate-100 disabled:opacity-40 rounded-lg px-3 py-2 transition"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>

          {user.role === 'REQUESTER' && (
            <span className="inline-flex items-center gap-1 text-xs font-medium bg-slate-100 text-slate-700 px-2.5 py-1.5 rounded-lg border border-slate-200">
              <Lock className="w-3 h-3" /> Scoped to {user.region}
            </span>
          )}
        </div>

        {/* Active filter chips + count */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {activeChips.map((chip) => (
              <button
                key={chip.label}
                onClick={chip.clear}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 text-brand-700 border border-blue-200 font-medium hover:bg-blue-100 transition"
              >
                {chip.label}
                <X className="w-3 h-3" />
              </button>
            ))}
            {activeChips.length > 1 && (
              <button
                onClick={clearAll}
                className="text-slate-500 hover:text-slate-900 font-semibold underline ml-1"
              >
                Clear all
              </button>
            )}
          </div>
          <span className="text-slate-500 font-medium">
            {sortedCases.length} obligation{sortedCases.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      <div className="card overflow-hidden">
        {loading && cases.length === 0 ? (
          <TableSkeleton rows={5} cols={6} />
        ) : loading ? (
          <div className="opacity-70 transition">
            <TableSkeleton rows={Math.max(2, Math.min(4, cases.length))} cols={6} />
          </div>
        ) : sortedCases.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <div className="text-slate-600 text-sm font-medium">
              No cases match the current filters or role visibility scope.
            </div>
            {activeChips.length > 0 && (
              <button
                onClick={clearAll}
                className="text-xs font-semibold text-brand-600 hover:underline"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                  <th className="py-3 px-4">
                    <button
                      onClick={() => toggleSort('caseId')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 transition"
                    >
                      Case <SortIcon col="caseId" />
                    </button>
                  </th>
                  <th className="py-3 px-3">Obligation & Vendor</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">
                    <button
                      onClick={() => toggleSort('riskScore')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 transition"
                    >
                      DS Risk Score <SortIcon col="riskScore" />
                    </button>
                  </th>
                  <th className="py-3 px-3">Owner</th>
                  <th className="py-3 px-3">Requested By</th>
                  <th className="py-3 px-3">
                    <button
                      onClick={() => toggleSort('dueDate')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 transition"
                    >
                      Due Date <SortIcon col="dueDate" />
                    </button>
                  </th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedCases.map((c) => (
                  <tr
                    key={c.caseId}
                    onClick={() => onSelectCase(c.caseId)}
                    className="hover:bg-blue-50/50 cursor-pointer transition group"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-brand-700 text-xs">
                        {c.caseId}
                      </div>
                      <div className="text-[11px] text-slate-400">{c.region}</div>
                    </td>
                    <td className="py-3 px-3 max-w-sm">
                      <div className="font-medium text-slate-900 line-clamp-2">
                        {c.extractedSummary}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {c.vendorName} • {c.contractId}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-medium">
                        {c.category}
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <RiskBadge band={c.riskBand} />
                        <span className="text-xs font-semibold text-slate-700">
                          {c.riskScore}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-xs">
                      <div className="font-medium text-slate-800">
                        {c.ownerName || 'Unassigned'}
                      </div>
                      <div className="text-slate-400">{c.ownerTeam}</div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-xs text-slate-700 font-medium">
                      {c.createdBy || '—'}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-xs">
                      <div
                        className={`font-semibold flex items-center gap-1 ${
                          c.isOverdue ? 'text-red-600' : 'text-slate-700'
                        }`}
                      >
                        {c.isOverdue && <AlertTriangle className="w-3.5 h-3.5" />}
                        {c.dueDate}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {c.isOverdue
                          ? `${Math.abs(c.daysUntilDue)}d overdue`
                          : `${c.daysUntilDue}d remaining`}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="py-3 px-3 text-right text-slate-400 group-hover:text-brand-600 transition">
                      <ChevronRight className="w-4 h-4 inline" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
