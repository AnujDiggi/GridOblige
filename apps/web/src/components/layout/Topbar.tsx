import React from 'react';
import { Menu, Moon, RefreshCw, Sun, UserRound } from 'lucide-react';
import { ActiveUser, DEMO_USERS, LoginIdentity } from '../../types';

export const Topbar: React.FC<{
  title: string;
  user: ActiveUser;
  identity: LoginIdentity;
  darkMode: boolean;
  loading: boolean;
  onOpenMobile: () => void;
  onRoleChange: (role: string) => void;
  onToggleTheme: () => void;
  onRefresh: () => void;
}> = ({
  title,
  user,
  identity,
  darkMode,
  loading,
  onOpenMobile,
  onRoleChange,
  onToggleTheme,
  onRefresh,
}) => (
  <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5 shrink-0 z-20">
    <div className="flex items-center gap-3 min-w-0">
      <button
        onClick={onOpenMobile}
        className="lg:hidden p-2 -ml-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 shrink-0"
        aria-label="Open navigation"
      >
        <Menu className="w-4 h-4" />
      </button>
      <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">{title}</h1>
    </div>

    <div className="flex items-center gap-2 sm:gap-3 w-full sm:w-auto justify-between sm:justify-end">
      <div className="flex items-center gap-2 bg-slate-100 px-2.5 py-1.5 rounded-lg border border-slate-200 flex-1 sm:flex-initial min-w-0">
        <span className="text-[11px] font-semibold text-slate-500 shrink-0">Role:</span>
        <select
          value={user.role}
          onChange={(e) => onRoleChange(e.target.value)}
          className="text-xs font-semibold bg-transparent text-slate-900 focus:outline-none truncate w-full sm:w-auto"
        >
          {DEMO_USERS.map((u) => (
            <option key={u.role} value={u.role}>
              {u.label} ({u.role})
            </option>
          ))}
        </select>
      </div>
      <div
        className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 min-w-0 max-w-[190px] sm:max-w-[250px]"
        title={[identity.name, identity.email].filter(Boolean).join(' • ') || 'Databricks Apps identity unavailable'}
      >
        <UserRound className="w-4 h-4 text-slate-500 shrink-0" />
        <div className="min-w-0 leading-tight">
          <div className="text-xs font-semibold text-slate-800 truncate">
            {identity.name || (identity.email ? 'Databricks account' : 'Identity unavailable')}
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            {identity.email || 'Databricks Apps sign-in required'}
          </div>
        </div>
      </div>
      <button
        onClick={onToggleTheme}
        className={`p-2 rounded-lg border transition shrink-0 focus:outline-none ${
          darkMode
            ? 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-amber-300'
            : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-600'
        }`}
        title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
        aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
      >
        {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>
      <button
        onClick={onRefresh}
        className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 transition shrink-0"
        title="Refresh data"
      >
        <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
      </button>
    </div>
  </header>
);
