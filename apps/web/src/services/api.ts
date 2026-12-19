import { ActiveUser, ContractRef, DashboardMetrics, ObligationCase, OwnerRef, AuditEvent, LoginIdentity } from '../types';

const headersFor = (user: ActiveUser) => ({
  'Content-Type': 'application/json',
  'x-user-role': user.role,
  'x-user-name': user.name,
  'x-user-region': user.region,
});

async function handleResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof data?.message === 'string'
        ? data.message
        : Array.isArray(data?.message)
          ? data.message.join(' ')
          : `Request failed (${res.status})`;
    const err: any = new Error(msg);
    err.status = res.status;
    err.guidance = data?.guidance;
    err.code = data?.code;
    throw err;
  }
  return data as T;
}

export const api = {
  getLoginIdentity: () =>
    fetch('/api/databricks/me').then((r) => handleResponse<LoginIdentity>(r)),

  getDashboard: (user: ActiveUser) =>
    fetch('/api/dashboard/metrics', { headers: headersFor(user) }).then((r) =>
      handleResponse<DashboardMetrics>(r),
    ),

  getContracts: (user: ActiveUser) =>
    fetch('/api/reference/contracts', { headers: headersFor(user) }).then((r) =>
      handleResponse<ContractRef[]>(r),
    ),

  getOwners: (user: ActiveUser) =>
    fetch('/api/reference/owners', { headers: headersFor(user) }).then((r) =>
      handleResponse<OwnerRef[]>(r),
    ),

  getCases: (
    user: ActiveUser,
    params?: { status?: string; riskBand?: string; category?: string; search?: string },
  ) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.riskBand) q.set('riskBand', params.riskBand);
    if (params?.category) q.set('category', params.category);
    if (params?.search) q.set('search', params.search);
    return fetch(`/api/cases?${q.toString()}`, { headers: headersFor(user) }).then((r) =>
      handleResponse<ObligationCase[]>(r),
    );
  },

  getCaseDetail: (user: ActiveUser, caseId: string) =>
    fetch(`/api/cases/${caseId}`, { headers: headersFor(user) }).then((r) =>
      handleResponse<ObligationCase>(r),
    ),

  createCase: (
    user: ActiveUser,
    payload: { contractId: string; rawText: string; requestedDueDate?: string },
  ) =>
    fetch('/api/cases', {
      method: 'POST',
      headers: headersFor(user),
      body: JSON.stringify(payload),
    }).then((r) => handleResponse<ObligationCase>(r)),

  transitionCase: (
    user: ActiveUser,
    caseId: string,
    payload: {
      targetStatus: string;
      comment?: string;
      assignedOwnerId?: string;
      dueDate?: string;
      category?: string;
    },
  ) =>
    fetch(`/api/cases/${caseId}/transition`, {
      method: 'POST',
      headers: headersFor(user),
      body: JSON.stringify(payload),
    }).then((r) => handleResponse<ObligationCase>(r)),

  getAudit: (user: ActiveUser, limit = 100) =>
    fetch(`/api/audit?limit=${limit}`, { headers: headersFor(user) }).then((r) =>
      handleResponse<AuditEvent[]>(r),
    ),
};
