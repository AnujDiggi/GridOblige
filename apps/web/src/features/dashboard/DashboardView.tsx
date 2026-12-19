import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Database,
  Download,
  Filter,
  Hourglass,
  Layers,
  MousePointerClick,
  RotateCcw,
  ShieldAlert,
  TrendingUp,
  X,
} from 'lucide-react';
import { DashboardMetrics, ObligationCase } from '../../types';
import { DashboardSkeleton, RiskBadge, StatusBadge } from '../../components/common';

const STATUS_ORDER = ['PENDING_APPROVAL', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'];
const CATEGORY_ORDER = ['Regulatory', 'Safety', 'Maintenance', 'Cybersecurity', 'Billing'];
const RISK_ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

const STATUS_COLORS: Record<string, string> = {
  PENDING_APPROVAL: '#f59e0b',
  APPROVED: '#3b82f6',
  IN_PROGRESS: '#6366f1',
  COMPLETED: '#10b981',
  REJECTED: '#ef4444',
};

const RISK_COLORS: Record<string, string> = {
  CRITICAL: '#dc2626',
  HIGH: '#f97316',
  MEDIUM: '#eab308',
  LOW: '#10b981',
};

export interface DashboardDrillDown {
  status?: string;
  riskBand?: string;
  category?: string;
  search?: string;
}

const CustomTooltip: React.FC<any> = ({ active, payload, label, totalCount, isCurrency }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg px-3 py-2 text-xs">
      {label && (
        <div className="font-bold text-slate-900 dark:text-slate-100 mb-1">
          {String(label).replace('_', ' ')}
        </div>
      )}
      {payload.map((entry: any) => {
        const val = Number(entry.value || 0);
        const pct = totalCount > 0 && !isCurrency ? ` (${Math.round((val / totalCount) * 100)}%)` : '';
        return (
          <div key={entry.name} className="flex items-center justify-between gap-4 py-0.5">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: entry.color || entry.payload?.fill || '#1d6fe8' }}
              />
              {String(entry.name || entry.dataKey).replace('_', ' ')}
            </span>
            <span className="font-bold text-slate-900 dark:text-white">
              {isCurrency ? `$${val.toLocaleString()}` : `${val}${pct}`}
            </span>
          </div>
        );
      })}
    </div>
  );
};

export const DashboardView: React.FC<{
  metrics: DashboardMetrics | null;
  cases: ObligationCase[];
  loading: boolean;
  onDrillDown: (filters: DashboardDrillDown) => void;
  onOpenCase: (caseId: string) => void;
  onExportCsv: () => void;
}> = ({ metrics, cases, loading, onDrillDown, onOpenCase, onExportCsv }) => {
  // Interactive Power BI-style cross-filter state (instant client-side filtering)
  const [regionFilter, setRegionFilter] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [riskFilter, setRiskFilter] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);

  // Interactive chart display modes
  const [riskChartType, setRiskChartType] = useState<'donut' | 'bar'>('donut');
  const [categoryMeasure, setCategoryMeasure] = useState<'count' | 'exposure'>('count');

  const toggle = (setter: React.Dispatch<React.SetStateAction<string | null>>, val: string) => {
    setter((prev) => (prev === val ? null : val));
  };

  const resetFilters = () => {
    setRegionFilter(null);
    setStatusFilter(null);
    setRiskFilter(null);
    setCategoryFilter(null);
  };

  const availableRegions = useMemo(() => {
    return Array.from(new Set(cases.map((c) => c.region).filter(Boolean))).sort();
  }, [cases]);

  // Apply all active cross-filters
  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      if (regionFilter && c.region !== regionFilter) return false;
      if (statusFilter && c.status !== statusFilter) return false;
      if (riskFilter && c.riskBand !== riskFilter) return false;
      if (categoryFilter && c.category !== categoryFilter) return false;
      return true;
    });
  }, [cases, regionFilter, statusFilter, riskFilter, categoryFilter]);

  const hasFilters = Boolean(regionFilter || statusFilter || riskFilter || categoryFilter);

  // Live recomputed KPIs & chart series from filteredCases
  const live = useMemo(() => {
    const totalCases = filteredCases.length;
    const pendingApproval = filteredCases.filter((c) => c.status === 'PENDING_APPROVAL').length;
    const completed = filteredCases.filter((c) => c.status === 'COMPLETED').length;
    const rejected = filteredCases.filter((c) => c.status === 'REJECTED').length;
    const overdue = filteredCases.filter((c) => c.isOverdue).length;
    const dueSoon = filteredCases.filter(
      (c) =>
        !['COMPLETED', 'REJECTED'].includes(c.status) &&
        c.daysUntilDue >= 0 &&
        c.daysUntilDue <= 7,
    ).length;
    const criticalOrHigh = filteredCases.filter(
      (c) =>
        ['CRITICAL', 'HIGH'].includes(c.riskBand) &&
        !['COMPLETED', 'REJECTED'].includes(c.status),
    ).length;
    const openSlaExposureUsd = filteredCases
      .filter((c) => !['COMPLETED', 'REJECTED'].includes(c.status))
      .reduce((sum, c) => sum + Number(c.slaPenaltyUsd || 0), 0);

    const completedRows = filteredCases.filter((c) => c.completedAt);
    const avgTurnaroundHours =
      completedRows.length > 0
        ? Number(
            (
              completedRows.reduce(
                (acc, r) =>
                  acc +
                  (new Date(r.completedAt!).getTime() - new Date(r.createdAt).getTime()) /
                    3600000,
                0,
              ) / completedRows.length
            ).toFixed(1),
          )
        : 0;

    const estimatedHoursSaved = Number((totalCases * 0.42).toFixed(1));

    const byStatus = STATUS_ORDER.map((name) => ({
      name,
      count: filteredCases.filter((c) => c.status === name).length,
    }));

    const byRiskBand = RISK_ORDER.map((name) => ({
      name,
      count: filteredCases.filter((c) => c.riskBand === name).length,
    }));

    const byCategory = CATEGORY_ORDER.map((name) => {
      const subset = filteredCases.filter((c) => c.category === name);
      const exposure = subset
        .filter((c) => !['COMPLETED', 'REJECTED'].includes(c.status))
        .reduce((s, c) => s + Number(c.slaPenaltyUsd || 0), 0);
      return { name, count: subset.length, exposure };
    });

    const regionMap: Record<
      string,
      { region: string; total: number; pending: number; active: number; completed: number; overdue: number }
    > = {};
    for (const c of filteredCases) {
      const reg = c.region || 'Unknown';
      if (!regionMap[reg]) {
        regionMap[reg] = { region: reg, total: 0, pending: 0, active: 0, completed: 0, overdue: 0 };
      }
      regionMap[reg].total++;
      if (c.status === 'PENDING_APPROVAL') regionMap[reg].pending++;
      else if (c.status === 'APPROVED' || c.status === 'IN_PROGRESS') regionMap[reg].active++;
      else if (c.status === 'COMPLETED') regionMap[reg].completed++;
      if (c.isOverdue) regionMap[reg].overdue++;
    }

    const stageAges: Record<string, { totalHrs: number; count: number }> = {};
    for (const c of filteredCases) {
      if (['COMPLETED', 'REJECTED'].includes(c.status)) continue;
      const ageHrs = Math.max(0, (Date.now() - new Date(c.createdAt).getTime()) / 3600000);
      if (!stageAges[c.status]) stageAges[c.status] = { totalHrs: 0, count: 0 };
      stageAges[c.status].totalHrs += ageHrs;
      stageAges[c.status].count++;
    }
    const bottlenecks = Object.entries(stageAges)
      .map(([stage, val]) => ({
        stage,
        openCases: val.count,
        avgAgeHours: Number((val.totalHrs / val.count).toFixed(1)),
      }))
      .sort((a, b) => b.openCases - a.openCases);

    const topBottleneck = bottlenecks[0] || { stage: 'NONE', openCases: 0, avgAgeHours: 0 };

    const priorityCases = [...filteredCases]
      .filter((c) => !['COMPLETED', 'REJECTED'].includes(c.status))
      .sort((a, b) => {
        if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
        if (a.status === 'PENDING_APPROVAL' && b.status !== 'PENDING_APPROVAL') return -1;
        if (b.status === 'PENDING_APPROVAL' && a.status !== 'PENDING_APPROVAL') return 1;
        return b.riskScore - a.riskScore;
      })
      .slice(0, 5);

    return {
      totalCases,
      pendingApproval,
      completed,
      rejected,
      overdue,
      dueSoon,
      criticalOrHigh,
      openSlaExposureUsd,
      avgTurnaroundHours,
      estimatedHoursSaved,
      byStatus,
      byRiskBand,
      byCategory,
      byRegion: Object.values(regionMap),
      bottlenecks,
      topBottleneck,
      priorityCases,
    };
  }, [filteredCases]);

  if (loading && !metrics) {
    return <DashboardSkeleton />;
  }
  if (!metrics) return null;

  const { governance } = metrics;

  return (
    <div className="space-y-5">
      {/* Scope banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-gradient-to-r from-brand-900 to-brand-700 text-white rounded-xl p-5 shadow-sm">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider text-blue-200 font-semibold">
            Interactive BI Dashboard • Live Gold Layer
          </p>
          <h2 className="text-xl font-bold mt-0.5 leading-tight">
            Utilities Contract Obligation Intelligence
          </h2>
          <p className="text-sm text-blue-100 mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>
              Scope: <span className="font-semibold text-white">{metrics.scope}</span>
            </span>
            <span className="text-blue-300">•</span>
            <span>
              Open SLA Exposure:{' '}
              <span className="font-semibold text-amber-300 tabular-nums">
                ${live.openSlaExposureUsd.toLocaleString('en-US')}
              </span>
            </span>
          </p>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-stretch gap-2.5 shrink-0">
          <div className="bg-white/10 border border-white/15 backdrop-blur rounded-lg px-4 py-2.5 min-w-[132px] flex flex-col justify-center">
            <div className="text-[10px] uppercase tracking-wide text-blue-200 font-medium whitespace-nowrap">
              Manual Effort Saved
            </div>
            <div className="text-lg font-bold text-white leading-tight mt-0.5 tabular-nums">
              {live.estimatedHoursSaved} <span className="text-xs font-medium text-blue-100">hrs</span>
            </div>
          </div>
          <div className="bg-white/10 border border-white/15 backdrop-blur rounded-lg px-4 py-2.5 min-w-[120px] flex flex-col justify-center">
            <div className="text-[10px] uppercase tracking-wide text-blue-200 font-medium whitespace-nowrap">
              Guardrail Blocks
            </div>
            <div className="text-lg font-bold text-emerald-300 leading-tight mt-0.5 tabular-nums">
              {metrics.kpis.blockedEvents}
            </div>
          </div>
          <button
            onClick={onExportCsv}
            disabled={cases.length === 0}
            className="inline-flex items-center justify-center gap-2 bg-white text-brand-900 hover:bg-blue-50 disabled:opacity-40 text-xs font-bold px-4 py-2.5 rounded-lg shadow-sm transition whitespace-nowrap"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
        </div>
      </div>

      {/* Power BI Cross-Filter Slicer Bar */}
      <div className="card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 pr-1">
            <Filter className="w-3.5 h-3.5 text-brand-600" /> Regions:
          </span>
          <button
            onClick={() => setRegionFilter(null)}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold transition border ${
              !regionFilter
                ? 'bg-brand-600 text-white border-brand-600'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-brand-400'
            }`}
          >
            All ({cases.length})
          </button>
          {availableRegions.map((reg) => {
            const count = cases.filter((c) => c.region === reg).length;
            const active = regionFilter === reg;
            return (
              <button
                key={reg}
                onClick={() => toggle(setRegionFilter, reg)}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold transition border ${
                  active
                    ? 'bg-brand-600 text-white border-brand-600'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-brand-400'
                }`}
              >
                {reg} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {hasFilters ? (
            <>
              {statusFilter && (
                <button
                  onClick={() => setStatusFilter(null)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200 font-semibold"
                >
                  {statusFilter.replace('_', ' ')} <X className="w-3 h-3" />
                </button>
              )}
              {riskFilter && (
                <button
                  onClick={() => setRiskFilter(null)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-red-100 text-red-800 border border-red-200 font-semibold"
                >
                  Risk: {riskFilter} <X className="w-3 h-3" />
                </button>
              )}
              {categoryFilter && (
                <button
                  onClick={() => setCategoryFilter(null)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-blue-100 text-blue-800 border border-blue-200 font-semibold"
                >
                  {categoryFilter} <X className="w-3 h-3" />
                </button>
              )}
              <button
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-semibold px-2 py-1"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
              <button
                onClick={() =>
                  onDrillDown({
                    status: statusFilter ?? 'ALL',
                    riskBand: riskFilter ?? 'ALL',
                    category: categoryFilter ?? 'ALL',
                  })
                }
                className="inline-flex items-center gap-1 bg-brand-600 hover:bg-brand-700 text-white font-semibold px-2.5 py-1 rounded-lg transition"
              >
                Open in Queue <ArrowRight className="w-3 h-3" />
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1 text-slate-500">
              <MousePointerClick className="w-3.5 h-3.5 text-brand-600" />
              Click any chart bar or slice to cross-filter live
            </span>
          )}
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          onClick={resetFilters}
          className="card p-4 text-left hover:border-brand-500 hover:-translate-y-0.5 transition group"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Filtered Obligations</span>
            <Layers className="w-4 h-4 text-brand-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">
            {live.totalCases}
            {hasFilters && (
              <span className="text-xs font-normal text-slate-400 ml-1.5">/ {cases.length}</span>
            )}
          </div>
          <div className="text-xs text-slate-500 mt-1 flex items-center justify-between">
            <span>{live.completed} completed • {live.rejected} rejected</span>
          </div>
        </button>

        <button
          onClick={() => toggle(setStatusFilter, 'PENDING_APPROVAL')}
          className={`card p-4 text-left hover:border-amber-500 hover:-translate-y-0.5 transition ${
            statusFilter === 'PENDING_APPROVAL' ? 'ring-2 ring-amber-500 border-amber-500' : ''
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Pending Human Approval</span>
            <Hourglass className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-amber-600 mt-2">{live.pendingApproval}</div>
          <div className="text-xs text-amber-700 mt-1">
            Bottleneck: {live.topBottleneck.stage.replace('_', ' ')} ({live.topBottleneck.avgAgeHours}h)
          </div>
        </button>

        <button
          onClick={() => toggle(setRiskFilter, 'CRITICAL')}
          className={`card p-4 text-left hover:border-red-500 hover:-translate-y-0.5 transition ${
            riskFilter === 'CRITICAL' ? 'ring-2 ring-red-500 border-red-500' : ''
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Overdue / High Risk</span>
            <AlertTriangle className="w-4 h-4 text-red-500" />
          </div>
          <div className="text-2xl font-bold text-red-600 mt-2">
            {live.overdue} <span className="text-sm font-normal text-slate-400">overdue</span>
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {live.dueSoon} due ≤7d • {live.criticalOrHigh} High/Critical
          </div>
        </button>

        <button
          onClick={() => toggle(setStatusFilter, 'COMPLETED')}
          className={`card p-4 text-left hover:border-emerald-500 hover:-translate-y-0.5 transition ${
            statusFilter === 'COMPLETED' ? 'ring-2 ring-emerald-500 border-emerald-500' : ''
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Avg Turnaround Time</span>
            <Clock className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-2">{live.avgTurnaroundHours} hrs</div>
          <div className="text-xs text-slate-500 mt-1">Submission to closure</div>
        </button>
      </div>

      {/* Charts row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-semibold text-slate-900">Volume by Workflow Status</h3>
              <p className="text-xs text-slate-500">Click any bar to cross-filter the dashboard</p>
            </div>
            <TrendingUp className="w-4 h-4 text-slate-400" />
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={live.byStatus} margin={{ top: 18, right: 12, left: -12, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10 }}
                  tickFormatter={(v) => v.replace('_', ' ')}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip content={<CustomTooltip totalCount={live.totalCases} />} />
                <Bar
                  dataKey="count"
                  name="Cases"
                  radius={[6, 6, 0, 0]}
                  className="cursor-pointer"
                  onClick={(data: any) => data?.name && toggle(setStatusFilter, data.name)}
                >
                  {live.byStatus.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill={STATUS_COLORS[entry.name] || '#64748b'}
                      fillOpacity={!statusFilter || statusFilter === entry.name ? 1 : 0.25}
                    />
                  ))}
                  <LabelList dataKey="count" position="top" fontSize={11} fontWeight={600} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-4 gap-2">
            <div>
              <h3 className="font-semibold text-slate-900">Explainable DS Risk Distribution</h3>
              <p className="text-xs text-slate-500">Click a band to cross-filter</p>
            </div>
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px] font-semibold">
              {(['donut', 'bar'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setRiskChartType(mode)}
                  className={`px-2 py-1 rounded-md capitalize transition ${
                    riskChartType === mode
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
          <div className="h-64 flex items-center relative">
            <ResponsiveContainer width="100%" height="100%">
              {riskChartType === 'donut' ? (
                <PieChart>
                  <Pie
                    data={live.byRiskBand}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={88}
                    paddingAngle={3}
                    className="cursor-pointer"
                    onClick={(data: any) => data?.name && toggle(setRiskFilter, data.name)}
                  >
                    {live.byRiskBand.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={RISK_COLORS[entry.name] || '#94a3b8'}
                        fillOpacity={!riskFilter || riskFilter === entry.name ? 1 : 0.25}
                      />
                    ))}
                  </Pie>
                  <Tooltip content={<CustomTooltip totalCount={live.totalCases} />} />
                  <Legend />
                </PieChart>
              ) : (
                <BarChart data={live.byRiskBand} margin={{ top: 18, right: 12, left: -12, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip content={<CustomTooltip totalCount={live.totalCases} />} />
                  <Bar
                    dataKey="count"
                    name="Cases"
                    radius={[6, 6, 0, 0]}
                    className="cursor-pointer"
                    onClick={(data: any) => data?.name && toggle(setRiskFilter, data.name)}
                  >
                    {live.byRiskBand.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={RISK_COLORS[entry.name] || '#94a3b8'}
                        fillOpacity={!riskFilter || riskFilter === entry.name ? 1 : 0.25}
                      />
                    ))}
                    <LabelList dataKey="count" position="top" fontSize={11} fontWeight={600} />
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
            {riskChartType === 'donut' && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-7">
                <span className="text-2xl font-extrabold text-slate-900">{live.totalCases}</span>
                <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                  Cases
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Charts row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-5">
          <div className="flex items-center justify-between mb-1 gap-2">
            <h3 className="font-semibold text-slate-900">Obligations by Utility Category</h3>
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setCategoryMeasure('count')}
                className={`px-2 py-1 rounded-md transition ${
                  categoryMeasure === 'count'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Count
              </button>
              <button
                type="button"
                onClick={() => setCategoryMeasure('exposure')}
                className={`px-2 py-1 rounded-md transition ${
                  categoryMeasure === 'exposure'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                SLA ($)
              </button>
            </div>
          </div>
          <p className="text-xs text-slate-500 mb-4">
            Click a category bar to cross-filter • Showing{' '}
            {categoryMeasure === 'count' ? 'obligation volume' : 'open SLA penalty exposure ($)'}
          </p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={live.byCategory} layout="vertical" margin={{ left: 12, right: 44 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v) =>
                    categoryMeasure === 'exposure' ? `$${Math.round(v / 1000)}k` : String(v)
                  }
                />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={95} />
                <Tooltip
                  content={
                    <CustomTooltip
                      totalCount={live.totalCases}
                      isCurrency={categoryMeasure === 'exposure'}
                    />
                  }
                />
                <Bar
                  dataKey={categoryMeasure}
                  name={categoryMeasure === 'exposure' ? 'Open SLA Exposure' : 'Cases'}
                  radius={[0, 6, 6, 0]}
                  className="cursor-pointer"
                  onClick={(data: any) => data?.name && toggle(setCategoryFilter, data.name)}
                >
                  {live.byCategory.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill={categoryMeasure === 'exposure' ? '#f59e0b' : '#1d6fe8'}
                      fillOpacity={!categoryFilter || categoryFilter === entry.name ? 1 : 0.25}
                    />
                  ))}
                  <LabelList
                    dataKey={categoryMeasure}
                    position="right"
                    fontSize={11}
                    fontWeight={600}
                    formatter={(v: number) =>
                      categoryMeasure === 'exposure' ? `$${Math.round(v / 1000)}k` : String(v)
                    }
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-1">
            <h3 className="font-semibold text-slate-900">Regional Workload (Stacked)</h3>
            <ShieldAlert className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-xs text-slate-500 mb-4">Click a region column to cross-filter</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={live.byRegion} margin={{ top: 5, right: 12, left: -12, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="region" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip content={<CustomTooltip />} />
                <Legend />
                <Bar
                  dataKey="pending"
                  name="Pending"
                  stackId="a"
                  fill="#f59e0b"
                  className="cursor-pointer"
                  onClick={(d: any) => d?.region && toggle(setRegionFilter, d.region)}
                />
                <Bar
                  dataKey="active"
                  name="Active"
                  stackId="a"
                  fill="#3b82f6"
                  className="cursor-pointer"
                  onClick={(d: any) => d?.region && toggle(setRegionFilter, d.region)}
                />
                <Bar
                  dataKey="completed"
                  name="Completed"
                  stackId="a"
                  fill="#10b981"
                  radius={[6, 6, 0, 0]}
                  className="cursor-pointer"
                  onClick={(d: any) => d?.region && toggle(setRegionFilter, d.region)}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Priority Action Panel */}
      {live.priorityCases.length > 0 && (
        <div className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-semibold text-slate-900">
                Needs Attention Now ({live.priorityCases.length})
              </h3>
              <p className="text-xs text-slate-500">
                Filtered live — click any obligation to review AI proposal, DS score, and approve
              </p>
            </div>
            <button
              onClick={() =>
                onDrillDown({
                  status: statusFilter ?? 'PENDING_APPROVAL',
                  riskBand: riskFilter ?? 'ALL',
                  category: categoryFilter ?? 'ALL',
                })
              }
              className="text-xs font-semibold text-brand-600 hover:underline inline-flex items-center gap-1"
            >
              View in Queue <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {live.priorityCases.map((c) => (
              <button
                key={c.caseId}
                onClick={() => onOpenCase(c.caseId)}
                className="w-full py-2.5 px-2 -mx-2 rounded-lg hover:bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-left transition"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-brand-600">{c.caseId}</span>
                    <span className="text-slate-400">•</span>
                    <span className="text-slate-500 truncate">{c.vendorName}</span>
                    {c.isOverdue && (
                      <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                        OVERDUE
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-medium text-slate-900 truncate mt-0.5">
                    {c.extractedSummary}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <RiskBadge band={c.riskBand} />
                  <span className="text-xs font-semibold text-slate-600 w-7 text-right">
                    {c.riskScore}
                  </span>
                  <StatusBadge status={c.status} />
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Bottlenecks + DE Lineage */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card p-5 lg:col-span-2">
          <h3 className="font-semibold text-slate-900 mb-1">Stage Bottleneck Analysis (Open Cases)</h3>
          <p className="text-xs text-slate-500 mb-4">Click a stage to cross-filter stuck cases</p>
          <div className="space-y-3">
            {live.bottlenecks.length === 0 ? (
              <div className="text-sm text-emerald-600 flex items-center gap-2 py-4">
                <CheckCircle2 className="w-5 h-5" /> No active bottlenecks in current filter!
              </div>
            ) : (
              live.bottlenecks.map((b) => {
                const maxCount = Math.max(...live.bottlenecks.map((x) => x.openCases), 1);
                const pct = Math.round((b.openCases / maxCount) * 100);
                return (
                  <button
                    key={b.stage}
                    onClick={() => toggle(setStatusFilter, b.stage)}
                    className={`w-full text-left bg-slate-50 border rounded-lg p-3 transition ${
                      statusFilter === b.stage
                        ? 'border-amber-500 ring-1 ring-amber-500'
                        : 'border-slate-200 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between text-sm mb-1.5">
                      <span className="font-semibold text-slate-800">
                        {b.stage.replace('_', ' ')}
                      </span>
                      <span className="text-xs font-medium text-slate-600">
                        {b.openCases} open •{' '}
                        <strong className="text-amber-700">{b.avgAgeHours}h avg age</strong>
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          b.stage === 'PENDING_APPROVAL' ? 'bg-amber-500' : 'bg-brand-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center gap-2 mb-3">
            <Database className="w-4 h-4 text-brand-600" />
            <h3 className="font-semibold text-slate-900">Data Engineering Lineage</h3>
          </div>
          {governance.lastEtl ? (
            <div className="space-y-2 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Latest ETL Run:</span>
                <span className="font-mono text-slate-900">{governance.lastEtl.run_id}</span>
              </div>
              <div className="flex justify-between">
                <span>Raw Rows:</span>
                <span className="font-semibold text-slate-900">{governance.lastEtl.raw_count}</span>
              </div>
              <div className="flex justify-between">
                <span>Accepted Curated:</span>
                <span className="font-semibold text-emerald-700">
                  {governance.lastEtl.accepted_count}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Duplicates Removed:</span>
                <span className="font-semibold text-amber-700">
                  {governance.lastEtl.deduped_count}
                </span>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 mt-2 text-[11px] leading-relaxed">
                {governance.lastEtl.notes}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">No ETL run metadata recorded.</p>
          )}
        </div>
      </div>
    </div>
  );
};
