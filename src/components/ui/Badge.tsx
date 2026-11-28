import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  ScanText,
  FileWarning,
  UploadCloud,
  Clock,
  Slash,
} from 'lucide-react';
import { DocumentStatus } from '../../types/index.ts';

export type BadgeStatus =
  | DocumentStatus
  | 'Indexed'
  | 'Ready'
  | 'Preparing'
  | 'Preparing for questions'
  | 'Queued'
  | 'Uploading'
  | 'Reading pages'
  | 'Running OCR'
  | 'Recoverable error'
  | 'Nonrecoverable error'
  | 'Cancelled'
  | 'Error'
  | 'Needs attention'
  | 'OCR'
  | 'Scan / OCR'
  | 'Partial'
  | 'Verified'
  | 'Unverified'
  | 'Insufficient Evidence'
  | 'Not enough evidence'
  | 'Well supported'
  | 'Partly supported'
  | 'Limited support'
  | 'Synthesizing...'
  | 'Source Deleted';

interface StatusBadgeProps {
  status: BadgeStatus;
  size?: 'sm' | 'md';
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  size = 'md',
  className = '',
}) => {
  const sizeStyles =
    size === 'sm' ? 'px-2.5 py-0.5 text-[11px] gap-1' : 'px-3 py-1 text-xs gap-1.5';

  const getBadgeConfig = () => {
    switch (status) {
      case 'Ready':
      case 'Indexed':
      case 'Verified':
      case 'Well supported':
        return {
          bg: 'bg-[var(--success-soft)] text-[var(--success)] border-[color-mix(in_srgb,var(--success)_35%,transparent)]',
          icon: <CheckCircle2 size={14} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />,
        };
      case 'Queued':
        return {
          bg: 'bg-[var(--surface-subtle)] text-[var(--text-muted)] border-[var(--border)]',
          icon: <Clock size={14} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />,
        };
      case 'Uploaded':
        return {
          bg: 'bg-[var(--accent-soft)] text-[var(--accent-ink)] border-[color-mix(in_srgb,var(--accent)_35%,transparent)]',
          icon: <UploadCloud size={14} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />,
        };
      case 'Processing':
      case 'Preparing':
      case 'Preparing for questions':
      case 'Uploading':
      case 'Reading pages':
      case 'Synthesizing...':
        return {
          bg: 'bg-[var(--accent-soft)] text-[var(--accent-ink)] border-[color-mix(in_srgb,var(--accent)_35%,transparent)]',
          icon: <Loader2 size={14} strokeWidth={1.6} className="shrink-0 animate-spin" aria-hidden="true" />,
        };
      case 'OCR':
      case 'Scan / OCR':
      case 'Running OCR':
        return {
          bg: 'bg-[var(--accent-soft)] text-[var(--accent-ink)] border-[color-mix(in_srgb,var(--accent)_35%,transparent)]',
          icon: <ScanText size={14} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />,
        };
      case 'Partial':
      case 'Partly supported':
      case 'Unverified':
      case 'Insufficient Evidence':
      case 'Not enough evidence':
      case 'Limited support':
      case 'Recoverable error':
        return {
          bg: 'bg-[var(--warning-soft)] text-[var(--warning)] border-[color-mix(in_srgb,var(--warning)_35%,transparent)]',
          icon: <AlertTriangle size={14} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />,
        };
      case 'Cancelled':
        return {
          bg: 'bg-[var(--surface-subtle)] text-[var(--text-muted)] border-[var(--border)]',
          icon: <Slash size={14} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />,
        };
      case 'Source Deleted':
        return {
          bg: 'bg-[var(--surface-subtle)] text-[var(--text-muted)] border-[var(--border)] line-through',
          icon: <FileWarning size={14} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />,
        };
      case 'Failed':
      case 'Error':
      case 'Needs attention':
      case 'Nonrecoverable error':
      default:
        return {
          bg: 'bg-[var(--danger-soft)] text-[var(--danger)] border-[color-mix(in_srgb,var(--danger)_35%,transparent)]',
          icon: <XCircle size={14} strokeWidth={1.6} className="shrink-0" aria-hidden="true" />,
        };
    }
  };

  const config = getBadgeConfig();

  return (
    <span
      className={`inline-flex items-center font-sans font-semibold rounded-[999px] border whitespace-nowrap transition-colors ${sizeStyles} ${config.bg} ${className}`}
    >
      {config.icon}
      <span>{status}</span>
    </span>
  );
};

export const Status = StatusBadge;
