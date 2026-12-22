import React, { useCallback, useEffect, useState } from 'react';
import {
  ClipboardList,
  FilePlus2,
  History,
  LayoutDashboard,
} from 'lucide-react';
import {
  ActiveUser,
  AuditEvent,
  ContractRef,
  DEMO_USERS,
  DashboardMetrics,
  LoginIdentity,
  ObligationCase,
  OwnerRef,
} from './types';
import { api } from './services/api';
import { exportCasesToCsv } from './utils/exportCsv';
import { AlertBanner, ToastContainer, ToastMessage } from './components/common';
import { NavItem, Sidebar, Topbar } from './components/layout';
import { DashboardDrillDown, DashboardView } from './features/dashboard/DashboardView';
import { CasesListView } from './features/cases/CasesListView';
import { CaseDetailView } from './features/cases/CaseDetailView';
import { IntakeView } from './features/cases/IntakeView';
import { AuditLogView } from './features/audit/AuditLogView';
import { LoginView } from './features/auth/LoginView';

type Tab = 'dashboard' | 'queue' | 'intake' | 'audit' | 'detail';

export default function App() {
  const [user, setUser] = useState<ActiveUser | null>(null);
  const [loginIdentity, setLoginIdentity] = useState<LoginIdentity>({ name: null, email: null });
  const [tab, setTab] = useState<Tab>('dashboard');
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [cases, setCases] = useState<ObligationCase[]>([]);
  const [allCases, setAllCases] = useState<ObligationCase[]>([]);
  const [contracts, setContracts] = useState<ContractRef[]>([]);
  const [owners, setOwners] = useState<OwnerRef[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [selectedCase, setSelectedCase] = useState<ObligationCase | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gridoblige-theme') === 'dark';
    } catch {
      return false;
    }
  });

  // Queue filters
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const pushToast = useCallback((text: string, type: ToastMessage['type'] = 'info') => {
    setToasts((prev) => [...prev.slice(-3), { id: Date.now() + Math.random(), type, text }]);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('gridoblige-theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    api
      .getLoginIdentity()
      .then(setLoginIdentity)
      .catch(() => setLoginIdentity({ name: null, email: null }));
  }, []);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setApiError(null);
    try {
      const [m, cList, fullList, cRefs, oRefs, aEvents] = await Promise.all([
        api.getDashboard(user),
        api.getCases(user, {
          status: statusFilter,
          riskBand: riskFilter,
          category: categoryFilter,
          search,
        }),
        api.getCases(user),
        api.getContracts(user),
        api.getOwners(user),
        api.getAudit(user, 120),
      ]);
      setMetrics(m);
      setCases(cList);
      setAllCases(fullList);
      setContracts(cRefs);
      setOwners(oRefs);
      setAuditEvents(aEvents);
    } catch (err: any) {
      setApiError(
        err.message || 'Cannot reach NestJS API on http://localhost:8000. Ensure API is running.',
      );
    } finally {
      setLoading(false);
    }
  }, [user, statusFilter, riskFilter, categoryFilter, search]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openCase = async (caseId: string) => {
    setApiError(null);
    const preview = cases.find((c) => c.caseId === caseId) || null;
    if (preview) {
      setSelectedCase(preview);
    }
    setTab('detail');
    setDetailLoading(true);
    try {
      const detail = await api.getCaseDetail(user, caseId);
      setSelectedCase(detail);
    } catch (err: any) {
      if (!preview) setTab('queue');
      setApiError(err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDrillDown = (filters: DashboardDrillDown) => {
    setStatusFilter(filters.status ?? 'ALL');
    setRiskFilter(filters.riskBand ?? 'ALL');
    setCategoryFilter(filters.category ?? 'ALL');
    setSearch(filters.search ?? '');
    setTab('queue');
  };

  const handleExportCsv = () => {
    exportCasesToCsv(cases);
    pushToast(`Exported ${cases.length} obligation(s) to CSV.`, 'success');
  };

  const handleRoleSwitch = (role: string) => {
    const next = DEMO_USERS.find((u) => u.role === role) || DEMO_USERS[0];
    setUser(next);
    pushToast(`Switched role to ${next.label} (${next.role}).`, 'info');
    if (next.role === 'AUDITOR' && tab === 'intake') {
      setTab('dashboard');
    }
    if (tab === 'detail' && selectedCase) {
      api
        .getCaseDetail(next, selectedCase.caseId)
        .then((d) => setSelectedCase(d))
        .catch((err) => {
          setSelectedCase(null);
          setTab('queue');
          setApiError(err.message);
        });
    }
  };

  const navConfig: (NavItem & { roles: ActiveUser['role'][] })[] = [
    { id: 'dashboard', label: 'BI Dashboard', icon: LayoutDashboard, roles: ['APPROVER', 'REQUESTER', 'AUDITOR'] },
    {
      id: 'queue',
      label: 'Obligation Queue',
      icon: ClipboardList,
      badge: metrics?.kpis.pendingApproval,
      roles: ['APPROVER', 'REQUESTER', 'AUDITOR'],
    },
    { id: 'intake', label: 'Submit Request', icon: FilePlus2, roles: ['APPROVER', 'REQUESTER'] },
    { id: 'audit', label: 'Audit Trail', icon: History, roles: ['APPROVER', 'REQUESTER', 'AUDITOR'] },
  ];

  const visibleNavItems = user ? navConfig.filter((item) => item.roles.includes(user.role)) : [];

  const pageTitles: Record<Tab, string> = {
    dashboard: 'Operational BI Dashboard',
    queue: 'Contract Obligation Queue',
    intake: 'New Obligation Request',
    audit: 'Audit Trail & Governance',
    detail: `Case Detail • ${selectedCase?.caseId || ''}`,
  };

  if (!user) {
    return (
      <LoginView
        onSelectUser={(selected) => {
          setUser(selected);
          setTab('dashboard');
        }}
      />
    );
  }

  return (
    <div className="h-screen overflow-hidden flex app-shell transition-colors duration-200">
      <Sidebar
        items={visibleNavItems}
        activeTab={tab}
        user={user}
        mobileOpen={mobileMenuOpen}
        onSelect={(id) => setTab(id as Tab)}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <Topbar
          title={pageTitles[tab]}
          user={user}
          identity={loginIdentity}
          darkMode={darkMode}
          loading={loading}
          onOpenMobile={() => setMobileMenuOpen(true)}
          onRoleChange={handleRoleSwitch}
          onToggleTheme={() => setDarkMode((v) => !v)}
          onRefresh={() => {
            loadAll();
            pushToast('Refreshing live data from Databricks...', 'info');
          }}
          onLogout={() => {
            setUser(null);
            setSelectedCase(null);
          }}
        />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-7xl w-full mx-auto">
            {apiError && (
              <AlertBanner
                variant="error"
                className="mb-4"
                onDismiss={() => setApiError(null)}
              >
                {apiError}
              </AlertBanner>
            )}

            {tab === 'dashboard' && (
              <DashboardView
                metrics={metrics}
                cases={allCases}
                loading={loading}
                onDrillDown={handleDrillDown}
                onOpenCase={openCase}
                onExportCsv={handleExportCsv}
              />
            )}

            {tab === 'queue' && (
              <CasesListView
                user={user}
                cases={cases}
                loading={loading}
                statusFilter={statusFilter}
                riskFilter={riskFilter}
                categoryFilter={categoryFilter}
                search={search}
                onStatusChange={setStatusFilter}
                onRiskChange={setRiskFilter}
                onCategoryChange={setCategoryFilter}
                onSearchChange={setSearch}
                onSelectCase={openCase}
                onExportCsv={handleExportCsv}
              />
            )}

            {tab === 'intake' && (
              <IntakeView
                user={user}
                contracts={contracts}
                onCreated={(created) => {
                  setSelectedCase(created);
                  setTab('detail');
                  pushToast(`Obligation ${created.caseId} created & sent for approval.`, 'success');
                  loadAll();
                }}
              />
            )}

            {tab === 'detail' && selectedCase && (
              <CaseDetailView
                user={user}
                item={selectedCase}
                owners={owners}
                detailLoading={detailLoading}
                onBack={() => {
                  setTab('queue');
                  loadAll();
                }}
                onUpdated={(updated) => {
                  setSelectedCase(updated);
                  pushToast(
                    `${updated.caseId} updated to ${updated.status.replace('_', ' ')}.`,
                    'success',
                  );
                  loadAll();
                }}
              />
            )}

            {tab === 'audit' && (
              <AuditLogView events={auditEvents} loading={loading} onOpenCase={openCase} />
            )}
          </div>
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
