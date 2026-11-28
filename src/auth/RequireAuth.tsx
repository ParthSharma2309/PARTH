import React, { useState } from 'react';
import { useAuth } from './AuthProvider.tsx';
import { LoginPage } from '../components/auth/LoginPage.tsx';
import { InactivityGuard } from './InactivityGuard.tsx';
import { Mail, RefreshCw } from 'lucide-react';
import { Button } from '../components/ui/Button.tsx';

interface RequireAuthProps {
  children: React.ReactNode;
  currentTabName?: string;
  autoSignOutMinutes?: number;
  onLoginSuccess?: () => void;
}

export const RequireAuth: React.FC<RequireAuthProps> = ({
  children,
  currentTabName,
  autoSignOutMinutes = 30,
  onLoginSuccess,
}) => {
  const { user, loading, isGuest, sendVerification } = useAuth();
  const [resendingVerification, setResendingVerification] = useState(false);
  const [resendStatus, setResendStatus] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--canvas)] text-[var(--text)] flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-6 py-5">
          <div className="w-8 h-8 border-2 border-[var(--border)] border-t-[var(--accent)] rounded-full animate-spin" />
          <p className="text-xs text-[var(--text-muted)] font-medium">Checking your session...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage targetTabName={currentTabName} onSuccess={onLoginSuccess} />;
  }

  const handleResend = async () => {
    setResendingVerification(true);
    setResendStatus(null);
    try {
      await sendVerification();
      setResendStatus('Verification email sent. Check your inbox.');
    } catch (err: unknown) {
      setResendStatus(err instanceof Error ? err.message : 'Could not send email.');
    } finally {
      setResendingVerification(false);
    }
  };

  const needsEmailVerification = !isGuest && user && !('isGuest' in user) && !user.emailVerified;

  return (
    <>
      {needsEmailVerification && (
        <div className="mx-3 mt-2 rounded-[8px] bg-[var(--warning-soft)] border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] text-[var(--text)] px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 z-40 relative">
          <div className="flex items-center gap-2 min-w-0">
            <Mail className="w-4 h-4 shrink-0 text-[var(--warning)]" aria-hidden="true" />
            <span>
              <strong>Verify your email</strong> (<span className="font-mono">{user.email}</span>) to turn on cloud sync. You can still read and ask questions on this device.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {resendStatus && (
              <span className="text-xs font-medium text-[var(--success)]">{resendStatus}</span>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={handleResend}
              isLoading={resendingVerification}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Resend verification email
            </Button>
          </div>
        </div>
      )}

      {children}

      <InactivityGuard timeoutMinutes={autoSignOutMinutes} />
    </>
  );
};
