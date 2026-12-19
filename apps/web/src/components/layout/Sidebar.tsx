import React from 'react';
import { Shield, X, Zap } from 'lucide-react';
import { ActiveUser } from '../../types';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ElementType;
  badge?: number;
}

export const Sidebar: React.FC<{
  items: NavItem[];
  activeTab: string;
  user: ActiveUser;
  mobileOpen: boolean;
  onSelect: (id: string) => void;
  onCloseMobile: () => void;
}> = ({ items, activeTab, user, mobileOpen, onSelect, onCloseMobile }) => (
  <>
    {mobileOpen && (
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px] z-30 lg:hidden"
        onClick={onCloseMobile}
      />
    )}

    <aside
      className={`fixed lg:static inset-y-0 left-0 z-40 w-64 h-screen bg-slate-900 text-slate-200 flex flex-col shrink-0 transition-transform duration-200 ease-out ${
        mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
      }`}
    >
      <div className="p-5 border-b border-slate-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-brand-600 flex items-center justify-center">
            <Zap className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="font-bold text-white leading-tight">GridOblige</div>
            <div className="text-[11px] text-slate-400">APP-009 • Utilities Edition</div>
          </div>
        </div>
        <button
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
        {items.map((item) => {
          const Icon = item.icon;
          const active =
            activeTab === item.id || (activeTab === 'detail' && item.id === 'queue');
          return (
            <button
              key={item.id}
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                active
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="w-4 h-4" />
                {item.label}
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500 text-slate-950">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800 space-y-2 text-xs shrink-0 mt-auto">
        <div className="flex items-center gap-1.5 text-slate-400 uppercase font-semibold tracking-wider text-[10px]">
          <Shield className="w-3.5 h-3.5 text-emerald-400" /> Active RBAC Session
        </div>
        <div className="font-semibold text-white">{user.label}</div>
        <div className="text-slate-400 leading-relaxed">{user.description}</div>
      </div>
    </aside>
  </>
);
