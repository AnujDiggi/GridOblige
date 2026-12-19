import React from 'react';
import { RISK_BADGE_STYLES } from '../../constants/badges';

export const RiskBadge: React.FC<{
  band: string;
  score?: number;
  showScoreSuffix?: boolean;
}> = ({ band, score, showScoreSuffix = false }) => (
  <span
    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${
      RISK_BADGE_STYLES[band] || 'bg-slate-200 text-slate-700'
    }`}
  >
    {band}
    {showScoreSuffix && typeof score === 'number' && ` RISK • ${score}/100`}
  </span>
);
