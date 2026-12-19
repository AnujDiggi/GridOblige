import React from 'react';
import { STATUS_BADGE_STYLES } from '../../constants/badges';

export const StatusBadge: React.FC<{ status: string; size?: 'sm' | 'md' }> = ({
  status,
  size = 'sm',
}) => (
  <span
    className={`inline-flex items-center rounded-full font-semibold border whitespace-nowrap ${
      size === 'md' ? 'px-3 py-1 text-xs' : 'px-2.5 py-1 text-[11px]'
    } ${STATUS_BADGE_STYLES[status] || 'bg-slate-100 text-slate-700 border-slate-200'}`}
  >
    {status.replace('_', ' ')}
  </span>
);
