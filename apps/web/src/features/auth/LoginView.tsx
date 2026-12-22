import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  UserCheck,
  Eye,
  Zap,
  ArrowRight,
  MapPin,
  FileText,
  Layers,
  Users,
} from 'lucide-react';
import { ActiveUser, DEMO_USERS, OwnerRef, UserRole } from '../../types';
import { api } from '../../services/api';
import sunsetImg from '../../assets/Sunset.png';

interface LoginViewProps {
  onSelectUser: (user: ActiveUser) => void;
}

interface DisplayUser extends ActiveUser {
  teamCode: string;
  badgeLabel?: string;
}

const ROLE_META: Record<
  UserRole,
  {
    icon: React.ReactNode;
    badge: string;
    avatarBg: string;
    label: string;
  }
> = {
  APPROVER: {
    icon: <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />,
    badge: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20',
    avatarBg: 'bg-indigo-600 text-white',
    label: 'Approver',
  },
  REQUESTER: {
    icon: <UserCheck className="w-3.5 h-3.5 text-sky-600" />,
    badge: 'bg-sky-50 text-sky-700 ring-1 ring-sky-600/20',
    avatarBg: 'bg-blue-600 text-white',
    label: 'Requester',
  },
  AUDITOR: {
    icon: <Eye className="w-3.5 h-3.5 text-amber-600" />,
    badge: 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/20',
    avatarBg: 'bg-amber-500 text-white',
    label: 'Auditor',
  },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const LoginView: React.FC<LoginViewProps> = ({ onSelectUser }) => {
  const [users, setUsers] = useState<DisplayUser[]>(
    DEMO_USERS.map((u) => ({ ...u, teamCode: 'TEAM-REG' })),
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .getOwners(DEMO_USERS[0])
      .then((owners: OwnerRef[]) => {
        if (!active || !Array.isArray(owners) || owners.length === 0) return;
        const mapped: DisplayUser[] = owners.map((o) => {
          const rawRole = (o.role || 'REQUESTER').toUpperCase();
          const role: UserRole =
            rawRole === 'APPROVER' || rawRole === 'ADMIN'
              ? 'APPROVER'
              : rawRole === 'AUDITOR'
                ? 'AUDITOR'
                : 'REQUESTER';
          return {
            role,
            name: o.name || o.email || 'User',
            region: o.region || 'ALL',
            label: o.role_display_name || o.team || role,
            teamCode: o.team || 'TEAM-OPS',
            badgeLabel: rawRole === 'ADMIN' ? 'Admin' : ROLE_META[role].label,
            description: `${o.region || 'All regions'}`,
          };
        });
        setUsers(mapped);
      })
      .catch(() => {
        // Fallback to DEMO_USERS if API is unavailable
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50">
      {/* Left Brand Panel */}
      <aside className="relative overflow-hidden lg:w-[340px] xl:w-[380px] shrink-0 bg-gradient-to-b from-[#0f2957] via-[#0d224a] to-[#081736] text-white p-8 flex flex-col justify-between">
        <img
          src={sunsetImg}
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-x-0 bottom-0 w-full h-80 object-cover object-bottom opacity-100"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-80 bg-gradient-to-b from-[#0d224a] via-[#0d224a]/15 to-transparent" />
        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-10">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center">
              <Zap className="w-5 h-5 text-sky-300" />
            </div>
            <div>
              <div className="font-bold text-lg leading-tight">GridOblige</div>
              <div className="text-xs text-slate-300">
                Utilities Contract Obligation Platform
              </div>
            </div>
          </div>

          <h2 className="text-2xl xl:text-3xl font-bold leading-snug tracking-tight">
            Streamline Contract Obligations for{' '}
            <span className="text-sky-400">Utilities</span>
          </h2>
          <p className="mt-4 text-sm text-slate-300 leading-relaxed">
            AI-powered platform to manage, track, and ensure compliance with
            utility contracts and operational obligations.
          </p>

          <div className="mt-8 space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="p-2 rounded-lg bg-white/10 border border-white/10 shrink-0">
                <FileText className="w-4 h-4 text-sky-300" />
              </div>
              <div>
                <div className="text-sm font-semibold">Contract Tracking</div>
                <div className="text-xs text-slate-300">
                  Centralize contracts and obligations
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="p-2 rounded-lg bg-white/10 border border-white/10 shrink-0">
                <Layers className="w-4 h-4 text-sky-300" />
              </div>
              <div>
                <div className="text-sm font-semibold">AI Intelligence</div>
                <div className="text-xs text-slate-300">
                  Auto-classify, extract and prioritize
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="p-2 rounded-lg bg-white/10 border border-white/10 shrink-0">
                <Zap className="w-4 h-4 text-sky-300" />
              </div>
              <div>
                <div className="text-sm font-semibold">Operational Efficiency</div>
                <div className="text-xs text-slate-300">
                  Faster approvals and assignments
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="p-2 rounded-lg bg-white/10 border border-white/10 shrink-0">
                <ShieldCheck className="w-4 h-4 text-sky-300" />
              </div>
              <div>
                <div className="text-sm font-semibold">Audit &amp; Governance</div>
                <div className="text-xs text-slate-300">
                  Complete audit trail and role-based access
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 pt-8 mt-8 border-t border-white/10 text-xs text-slate-300">
          Powered by Databricks Unity Catalog
        </div>
      </aside>

      {/* Right Workspace Selector */}
      <main className="flex-1 p-6 md:p-10 lg:p-12 overflow-y-auto">
        <div className="max-w-5xl mx-auto">
          <div className="flex items-center gap-4 mb-8">
            <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-600/25 shrink-0">
              <Zap className="w-6 h-6" />
            </div>
            <div>
              <div className="text-sm font-medium text-slate-500">Welcome to</div>
              <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">
                Grid<span className="text-indigo-600">Oblige</span>
              </h1>
              <p className="text-sm text-slate-500 mt-0.5">
                Select your workspace to continue
              </p>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-sm animate-pulse flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-slate-200 shrink-0" />
                        <div className="space-y-2">
                          <div className="h-3.5 w-28 rounded bg-slate-200" />
                          <div className="h-3 w-20 rounded bg-slate-100" />
                        </div>
                      </div>
                      <div className="h-5 w-16 rounded-full bg-slate-200" />
                    </div>
                    <div className="mt-4 flex items-center gap-4">
                      <div className="h-3 w-20 rounded bg-slate-100" />
                      <div className="h-3 w-24 rounded bg-slate-100" />
                    </div>
                  </div>
                  <div className="mt-4 h-8 w-full rounded-xl bg-slate-100" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {users.map((u, idx) => {
                const meta = ROLE_META[u.role] || ROLE_META.REQUESTER;
                const regionLabel = u.region === 'ALL' ? 'All Regions' : u.region;
                return (
                  <div
                    key={`${u.name}-${u.role}-${idx}`}
                    className="group rounded-2xl bg-white border border-slate-200/90 hover:border-indigo-500/70 p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center font-semibold text-xs shrink-0 ${meta.avatarBg}`}
                          >
                            {getInitials(u.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-slate-900 truncate">
                              {u.name}
                            </div>
                            <div className="text-xs text-slate-500 truncate">
                              {u.label}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full shrink-0 ${meta.badge}`}
                        >
                          {meta.icon}
                          {u.badgeLabel || meta.label}
                        </span>
                      </div>

                      <div className="mt-4 flex items-center gap-4 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          {regionLabel}
                        </span>
                        <span className="inline-flex items-center gap-1 truncate">
                          <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          {u.teamCode}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectUser(u)}
                      className="mt-4 w-full py-2 px-3 rounded-xl text-xs font-semibold border border-slate-200 text-indigo-700 bg-white group-hover:bg-indigo-600 group-hover:text-white group-hover:border-indigo-600 transition-colors flex items-center justify-center gap-1.5"
                    >
                      Enter Workspace
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
