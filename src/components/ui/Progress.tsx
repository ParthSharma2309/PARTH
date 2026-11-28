import React from 'react';

export interface ProgressProps {
  label: string;
  /** Determinate value 0..100 ONLY when real byte or step progress is measured; omit for indeterminate */
  value?: number;
  tone?: 'accent' | 'success' | 'warning' | 'danger';
  showPercent?: boolean;
  className?: string;
}

export const Progress: React.FC<ProgressProps> = ({
  label,
  value,
  tone = 'accent',
  showPercent = true,
  className = '',
}) => {
  const isDeterminate = typeof value === 'number' && Number.isFinite(value);
  const clamped = isDeterminate ? Math.max(0, Math.min(100, Math.round(value))) : undefined;

  const barTone: Record<NonNullable<ProgressProps['tone']>, string> = {
    accent: 'bg-[var(--accent)]',
    success: 'bg-[var(--success)]',
    warning: 'bg-[var(--warning)]',
    danger: 'bg-[var(--danger)]',
  };

  return (
    <div className={`w-full space-y-1.5 ${className}`}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-sans font-medium text-[var(--text)] truncate">{label}</span>
        {isDeterminate && showPercent && (
          <span className="mono text-[11px] shrink-0">{clamped}%</span>
        )}
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        className="w-full h-1.5 rounded-[999px] bg-[var(--surface-subtle)] border border-[var(--border)] overflow-hidden"
      >
        {isDeterminate ? (
          <div
            className={`h-full transition-[width] duration-150 ${barTone[tone]}`}
            style={{ width: `${clamped}%` }}
          />
        ) : (
          <div
            className={`h-full w-2/5 animate-pulse rounded-[999px] ${barTone[tone]}`}
          />
        )}
      </div>
    </div>
  );
};
