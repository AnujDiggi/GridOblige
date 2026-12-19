import { ObligationCase } from '../types';

export function exportCasesToCsv(cases: ObligationCase[], filename = 'gridoblige-obligations.csv') {
  const headers = [
    'case_id',
    'contract_id',
    'vendor_name',
    'region',
    'category',
    'status',
    'risk_band',
    'risk_score',
    'owner_name',
    'owner_team',
    'due_date',
    'sla_penalty_usd',
    'summary',
  ];

  const escape = (val: unknown) => {
    const str = String(val ?? '').replace(/\r?\n/g, ' ');
    return `"${str.replace(/"/g, '""')}"`;
  };

  const rows = cases.map((c) =>
    [
      c.caseId,
      c.contractId,
      c.vendorName,
      c.region,
      c.category,
      c.status,
      c.riskBand,
      c.riskScore,
      c.ownerName,
      c.ownerTeam,
      c.dueDate,
      c.slaPenaltyUsd,
      c.extractedSummary,
    ]
      .map(escape)
      .join(','),
  );

  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
