import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { CheckCircle2, AlertTriangle, Info, X, RotateCcw } from 'lucide-react';
import { Button, IconButton } from './Button.tsx';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: string;
  message: string;
  type?: ToastType;
  duration?: number;
  onUndo?: () => void;
  undoAction?: () => void | Promise<void>;
}

interface ToastContextType {
  showToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const useToast = (): ToastContextType => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
};

export const useOptionalToast = (): ToastContextType | undefined => {
  return useContext(ToastContext);
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newToast: ToastItem = {
      id,
      type: 'info',
      duration: toast.onUndo || toast.undoAction ? 5000 : 3500,
      ...toast,
    };
    setToasts((prev) => [...prev, newToast]);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-md w-full pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} onDismiss={() => dismissToast(toast.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
};

const ToastCard: React.FC<{ toast: ToastItem; onDismiss: () => void }> = ({
  toast,
  onDismiss,
}) => {
  useEffect(() => {
    const timer = setTimeout(() => {
      onDismiss();
    }, toast.duration || 3500);
    return () => clearTimeout(timer);
  }, [toast.duration, onDismiss]);

  const iconMap = {
    success: <CheckCircle2 size={16} strokeWidth={1.6} className="text-[var(--success)] shrink-0" />,
    error: <AlertTriangle size={16} strokeWidth={1.6} className="text-[var(--danger)] shrink-0" />,
    warning: <AlertTriangle size={16} strokeWidth={1.6} className="text-[var(--warning)] shrink-0" />,
    info: <Info size={16} strokeWidth={1.6} className="text-[var(--accent)] shrink-0" />,
  };

  const undoFn = toast.onUndo || toast.undoAction;

  return (
    <div
      style={{ boxShadow: 'var(--shadow-menu)' }}
      className="pointer-events-auto flex items-center justify-between gap-3 px-4 py-2.5 rounded-[8px] bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--text)] text-xs font-sans"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {iconMap[toast.type || 'info']}
        <span className="font-medium leading-snug break-words">{toast.message}</span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {undoFn && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              undoFn();
              onDismiss();
            }}
            leftIcon={<RotateCcw size={12} />}
          >
            Undo
          </Button>
        )}
        <IconButton onClick={onDismiss} aria-label="Dismiss notification" size="sm">
          <X size={14} />
        </IconButton>
      </div>
    </div>
  );
};

export interface ToastProps {
  message: string;
  type?: ToastType;
  duration?: number;
  onUndo?: () => void;
  onClose: () => void;
}

export const Toast: React.FC<ToastProps> = ({
  message,
  type = 'info',
  duration = 3500,
  onUndo,
  onClose,
}) => {
  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-md w-full pointer-events-none px-4 sm:px-0"
    >
      <ToastCard
        toast={{ id: 'standalone-toast', message, type, duration, onUndo }}
        onDismiss={onClose}
      />
    </div>
  );
};
