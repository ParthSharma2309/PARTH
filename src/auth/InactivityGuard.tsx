import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Clock, LogOut, CheckCircle } from 'lucide-react';
import { useAuth } from './AuthProvider.tsx';
import { Button } from '../components/ui/Button.tsx';

interface InactivityGuardProps {
  timeoutMinutes?: number; // default: 30 minutes, 0 = disabled
}

export const InactivityGuard: React.FC<InactivityGuardProps> = ({ timeoutMinutes = 30 }) => {
  const { user, signOut } = useAuth();
  const [showWarning, setShowWarning] = useState<boolean>(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(60);

  const lastActivityRef = useRef<number>(Date.now());

  const timeoutMs = (timeoutMinutes || 30) * 60 * 1000;
  const warningLeadMs = 60 * 1000;

  const resetTimer = useCallback(() => {
    lastActivityRef.current = Date.now();
    setShowWarning(false);
    setSecondsLeft(60);
  }, []);

  const handleStaySignedIn = () => {
    resetTimer();
  };

  const handleManualSignOut = () => {
    setShowWarning(false);
    signOut();
  };

  useEffect(() => {
    if (!user || timeoutMinutes <= 0) {
      setShowWarning(false);
      return;
    }

    const events = ['mousemove', 'keydown', 'touchstart', 'scroll', 'click'];
    const handleActivity = () => {
      if (!showWarning) {
        lastActivityRef.current = Date.now();
      }
    };

    events.forEach((evt) => window.addEventListener(evt, handleActivity, { passive: true }));

    const interval = setInterval(() => {
      const now = Date.now();
      const elapsed = now - lastActivityRef.current;
      const remainingMs = timeoutMs - elapsed;

      if (remainingMs <= 0) {
        setShowWarning(false);
        signOut();
      } else if (remainingMs <= warningLeadMs) {
        setShowWarning(true);
        setSecondsLeft(Math.max(1, Math.ceil(remainingMs / 1000)));
      } else {
        setShowWarning(false);
      }
    }, 1000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, handleActivity));
      clearInterval(interval);
    };
  }, [user, timeoutMinutes, timeoutMs, warningLeadMs, showWarning, signOut]);

  if (!showWarning || !user) return null;

  return (
    <div
      role="alertdialog"
      aria-label="Session timeout notice"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-6 sm:right-6 z-50 sm:max-w-sm sm:w-full"
    >
      <div
        style={{ boxShadow: 'var(--shadow-dialog)' }}
        className="bg-[var(--surface)] border border-[var(--border-strong)] rounded-[10px] p-4 text-[var(--text)]"
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-[8px] bg-[var(--warning-soft)] text-[var(--warning)] flex items-center justify-center shrink-0 border border-[color-mix(in_srgb,var(--warning)_35%,transparent)]">
            <Clock className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-[var(--warning)] font-sans">
                Signing out soon
              </h4>
              <span className="text-xs font-mono font-semibold text-[var(--warning)] px-1.5 py-0.5 rounded-[4px] bg-[var(--warning-soft)] tabular-nums">
                {secondsLeft}s
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              You will be signed out due to inactivity in {secondsLeft} seconds.
            </p>

            <div className="flex flex-wrap items-center gap-2 mt-3 pt-2.5 border-t border-[var(--border)]">
              <Button
                variant="primary"
                size="sm"
                onClick={handleStaySignedIn}
                leftIcon={<CheckCircle className="w-3.5 h-3.5" />}
                className="flex-1"
              >
                Stay signed in
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleManualSignOut}
                leftIcon={<LogOut className="w-3.5 h-3.5" />}
              >
                Sign out
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
