import React from 'react';

export interface EmptyStateProps {
  eyebrow?: string;
  title: string;
  description: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  eyebrow,
  title,
  description,
  icon,
  action,
  secondaryAction,
  className = '',
}) => (
  <div
    className={`bg-[var(--surface)] border border-[var(--border)] rounded-[8px] px-6 py-10 sm:px-8 sm:py-12 ${className}`}
  >
    <div className="max-w-lg space-y-3">
      {icon && (
        <div className="w-10 h-10 rounded-[6px] bg-[var(--surface-subtle)] border border-[var(--border)] text-[var(--text-muted)] flex items-center justify-center">
          {icon}
        </div>
      )}
      {eyebrow && (
        <p className="mono text-[11px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
          {eyebrow}
        </p>
      )}
      <h2
        className="text-xl sm:text-2xl font-medium text-[var(--text)] leading-snug"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        {title}
      </h2>
      <p className="text-sm text-[var(--text-muted)] leading-relaxed max-w-[48ch]">
        {description}
      </p>
      {(action || secondaryAction) && (
        <div className="pt-2 flex flex-wrap items-center gap-3">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  </div>
);
