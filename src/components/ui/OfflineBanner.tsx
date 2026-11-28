import React, { useState, useEffect } from 'react';
import { WifiOff } from 'lucide-react';
import { StatusBadge } from './Badge.tsx';

export const OfflineBanner: React.FC = () => {
  const [isOffline, setIsOffline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? !navigator.onLine : false;
  });

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (!isOffline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full bg-[var(--warning-soft)] text-[var(--text)] px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2 border-b border-[color-mix(in_srgb,var(--warning)_35%,transparent)] z-50 shrink-0"
    >
      <div className="flex items-center gap-2 min-w-0">
        <WifiOff size={15} className="shrink-0 text-[var(--warning)]" aria-hidden="true" />
        <span className="font-semibold text-[var(--warning)]">Offline mode</span>
        <span className="text-[var(--text)] hidden sm:inline">
          Saved documents, notes, and previous answers remain readable. New questions require an internet connection.
        </span>
      </div>
      <StatusBadge status="Indexed" size="sm" />
    </div>
  );
};
