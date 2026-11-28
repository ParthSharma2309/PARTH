import React from 'react';

export interface SkeletonProps {
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className = '' }) => (
  <div
    aria-hidden="true"
    className={`animate-pulse rounded-[4px] bg-[var(--surface-subtle)] border border-[var(--border)]/40 ${className}`}
  />
);

export const AnswerSkeleton: React.FC<{ stageLabel?: string }> = ({
  stageLabel = 'Searching your documents',
}) => (
  <div
    className="w-full max-w-[70ch] py-4 space-y-4"
    aria-busy="true"
  >
    <div className="flex items-center gap-2 text-xs font-mono text-[var(--text-muted)]">
      <span className="inline-block w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse" aria-hidden="true" />
      <span>{stageLabel}</span>
    </div>
    <div className="space-y-2.5">
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-[92%]" />
      <Skeleton className="h-4 w-[84%]" />
      <Skeleton className="h-4 w-[62%]" />
    </div>
  </div>
);

export const ListSkeleton: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div className="space-y-3" aria-busy="true" aria-label="Loading items">
    {Array.from({ length: rows }).map((_, idx) => (
      <div
        key={idx}
        className="p-4 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] space-y-2"
      >
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="h-5 w-16 rounded-[999px]" />
        </div>
        <Skeleton className="h-3.5 w-3/4" />
      </div>
    ))}
  </div>
);
