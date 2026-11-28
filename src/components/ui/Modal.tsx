import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './Button.tsx';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  hideHeader?: boolean;
  noPadding?: boolean;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  maxWidth = 'md',
  initialFocusRef,
  hideHeader = false,
  noPadding = false,
}) => {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  // Capture triggering element before opening and restore focus upon closing
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      wasOpenRef.current = true;
      const frame = requestAnimationFrame(() => {
        if (initialFocusRef?.current) {
          initialFocusRef.current.focus();
        } else if (dialogRef.current) {
          const first = dialogRef.current.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
          if (first) {
            first.focus();
          } else {
            dialogRef.current.focus();
          }
        }
      });
      return () => cancelAnimationFrame(frame);
    }

    if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      const toRestore = previousFocusRef.current;
      previousFocusRef.current = null;
      if (toRestore && typeof toRestore.focus === 'function' && toRestore.isConnected) {
        requestAnimationFrame(() => toRestore.focus());
      }
    }
  }, [isOpen, initialFocusRef]);

  // Restore focus on unmount if still open
  useEffect(() => {
    return () => {
      if (wasOpenRef.current && previousFocusRef.current?.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, []);

  // Keyboard trap (Escape + Tab)
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);

        if (focusable.length === 0) {
          e.preventDefault();
          dialogRef.current.focus();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const widthClasses: Record<NonNullable<ModalProps['maxWidth']>, string> = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-2xl',
    '2xl': 'max-w-4xl',
    full: 'max-w-[calc(100vw-24px)] h-[calc(100dvh-24px)]',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/55 overflow-y-auto"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        style={{ boxShadow: 'var(--shadow-dialog)' }}
        className={`w-full ${widthClasses[maxWidth]} max-h-[calc(100dvh-24px)] flex flex-col bg-[var(--surface)] border border-[var(--border-strong)] rounded-[10px] overflow-hidden focus:outline-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        {hideHeader ? (
          <h2 id={titleId} className="sr-only">
            {title}
          </h2>
        ) : (
          <div className="flex items-start justify-between gap-4 px-5 sm:px-6 pt-5 pb-4 border-b border-[var(--border)] shrink-0">
            <div className="min-w-0">
              <h2
                id={titleId}
                className="text-lg font-semibold text-[var(--text)] leading-snug tracking-[-0.01em]"
              >
                {title}
              </h2>
              {description && (
                <p
                  id={descriptionId}
                  className="mt-1 text-xs text-[var(--text-muted)] font-sans leading-relaxed"
                >
                  {description}
                </p>
              )}
            </div>
            <IconButton
              onClick={onClose}
              aria-label="Close dialog"
              variant="ghost"
              size="sm"
              className="-mr-1.5 -mt-1"
            >
              <X size={18} />
            </IconButton>
          </div>
        )}

        <div
          className={`${
            noPadding ? 'flex-1 min-h-0 flex flex-col overflow-hidden' : 'px-5 sm:px-6 py-5 overflow-y-auto flex-1 min-h-0'
          } text-sm text-[var(--text)] font-sans`}
        >
          {children}
        </div>

        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 sm:px-6 py-4 bg-[var(--surface-subtle)] border-t border-[var(--border)] shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

export const Dialog = Modal;

