import React from 'react';

const Bone: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`animate-pulse bg-slate-200 rounded ${className}`} />
);

export const TableSkeleton: React.FC<{ rows?: number; cols?: number }> = ({
  rows = 5,
  cols = 6,
}) => (
  <div className="divide-y divide-slate-100">
    {Array.from({ length: rows }).map((_, r) => (
      <div key={r} className="flex items-center gap-4 px-4 py-4">
        <Bone className="h-4 w-24 shrink-0" />
        <div className="flex-1 space-y-2">
          <Bone className="h-4 w-3/4" />
          <Bone className="h-3 w-1/3" />
        </div>
        {Array.from({ length: Math.max(0, cols - 2) }).map((__, c) => (
          <Bone key={c} className="h-5 w-20 shrink-0 hidden sm:block" />
        ))}
      </div>
    ))}
  </div>
);

export const DashboardSkeleton: React.FC = () => (
  <div className="space-y-6">
    <div className="rounded-xl p-5 bg-slate-200/80 animate-pulse h-24" />
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="card p-4 space-y-3">
          <Bone className="h-3 w-28" />
          <Bone className="h-8 w-16" />
          <Bone className="h-3 w-36" />
        </div>
      ))}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="card p-5 space-y-4">
        <Bone className="h-4 w-48" />
        <Bone className="h-60 w-full rounded-lg" />
      </div>
      <div className="card p-5 space-y-4">
        <Bone className="h-4 w-48" />
        <Bone className="h-60 w-full rounded-lg" />
      </div>
    </div>
  </div>
);

export const CaseDetailSectionsSkeleton: React.FC = () => (
  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
    <div className="card p-5 space-y-4">
      <div className="flex justify-between">
        <Bone className="h-5 w-48" />
        <Bone className="h-5 w-28" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="p-3 rounded-lg bg-slate-50 border border-slate-100 space-y-2">
            <Bone className="h-3 w-20" />
            <Bone className="h-4 w-28" />
          </div>
        ))}
      </div>
      <Bone className="h-14 w-full rounded-lg" />
      <Bone className="h-16 w-full rounded-lg" />
    </div>
    <div className="card p-5 space-y-4">
      <div className="flex justify-between">
        <Bone className="h-5 w-52" />
        <Bone className="h-5 w-24" />
      </div>
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 flex items-center gap-4">
        <Bone className="h-12 w-12 rounded-lg shrink-0" />
        <div className="flex-1 space-y-2">
          <Bone className="h-4 w-32" />
          <Bone className="h-3 w-full" />
        </div>
      </div>
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="space-y-1.5">
          <div className="flex justify-between">
            <Bone className="h-3 w-36" />
            <Bone className="h-3 w-12" />
          </div>
          <Bone className="h-2 w-full rounded-full" />
        </div>
      ))}
    </div>
  </div>
);
