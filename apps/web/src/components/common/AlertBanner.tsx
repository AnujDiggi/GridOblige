import React from 'react';
import { AlertCircle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';

type Variant = 'error' | 'warning' | 'success' | 'info';

const STYLES: Record<Variant, string> = {
  error: 'bg-red-50 border-red-200 text-red-900',
  warning: 'bg-amber-50 border-amber-200 text-amber-900',
  success: 'bg-emerald-50 border-emerald-200 text-emerald-800',
  info: 'bg-blue-50 border-blue-200 text-blue-950',
};

const ICONS: Record<Variant, React.ElementType> = {
  error: AlertCircle,
  warning: ShieldAlert,
  success: CheckCircle2,
  info: Info,
};

export const AlertBanner: React.FC<{
  variant?: Variant;
  title?: string;
  children: React.ReactNode;
  onDismiss?: () => void;
  className?: string;
}> = ({ variant = 'info', title, children, onDismiss, className = '' }) => {
  const Icon = ICONS[variant];
  return (
    <div
      className={`p-3.5 rounded-lg border text-sm flex items-start gap-2.5 ${STYLES[variant]} ${className}`}
    >
      <Icon className="w-4 h-4 shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        {title && <div className="font-semibold mb-0.5">{title}</div>}
        <div>{children}</div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs font-bold underline shrink-0"
        >
          Dismiss
        </button>
      )}
    </div>
  );
};
