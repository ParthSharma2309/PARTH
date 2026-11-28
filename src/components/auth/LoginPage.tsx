import React, { useState, useEffect, useRef, useId } from 'react';
import {
  Mail,
  Lock,
  User,
  ArrowRight,
  AlertCircle,
  Eye,
  EyeOff,
  Check,
  X,
  Laptop,
  RefreshCw,
  ShieldAlert,
  Copy,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider.tsx';
import { auth, isFirebaseConfigured } from '../../lib/firebase.ts';
import { useToast } from '../ui/Toast.tsx';
import { Button } from '../ui/Button.tsx';
import { Modal } from '../ui/Modal.tsx';

interface LoginPageProps {
  onSuccess?: () => void;
  targetTabName?: string;
}

type TabMode = 'signin' | 'signup';

interface PasswordCriteria {
  hasMinLength: boolean;
  hasUpperAndLower: boolean;
  hasNumber: boolean;
  hasSpecialChar: boolean;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onSuccess, targetTabName }) => {
  const {
    signIn,
    signUp,
    signInWithGoogle,
    continueAsGuest,
    resetPassword,
    sendVerification,
    user,
  } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<TabMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  // Validation & Error states
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmPasswordError, setConfirmPasswordError] = useState<string | null>(null);
  const [termsError, setTermsError] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const [isShaking, setIsShaking] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Forgot Password inline panel
  const [isForgotPasswordOpen, setIsForgotPasswordOpen] = useState(false);
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState('');
  const [forgotPasswordSuccess, setForgotPasswordSuccess] = useState(false);
  const [forgotPasswordTimer, setForgotPasswordTimer] = useState(0);

  // Email Verification Screen
  const [showVerificationScreen, setShowVerificationScreen] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState('');
  const [verificationResendTimer, setVerificationResendTimer] = useState(0);
  const [isCheckingVerification, setIsCheckingVerification] = useState(false);

  // Brute Force Lockout
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutTimer, setLockoutTimer] = useState(0);

  // Terms & Privacy Modals
  const [activeLegalModal, setActiveLegalModal] = useState<'terms' | 'privacy' | null>(null);

  const emailInputRef = useRef<HTMLInputElement>(null);
  const errorLiveId = useId();

  // Trigger shake effect on form errors
  const triggerShake = () => {
    setIsShaking(true);
    setTimeout(() => setIsShaking(false), 450);
  };

  // Lockout countdown timer
  useEffect(() => {
    if (lockoutTimer <= 0) return;
    const interval = setInterval(() => {
      setLockoutTimer((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [lockoutTimer]);

  // Forgot password resend countdown
  useEffect(() => {
    if (forgotPasswordTimer <= 0) return;
    const interval = setInterval(() => {
      setForgotPasswordTimer((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [forgotPasswordTimer]);

  // Verification resend countdown
  useEffect(() => {
    if (verificationResendTimer <= 0) return;
    const interval = setInterval(() => {
      setVerificationResendTimer((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [verificationResendTimer]);

  // Password criteria computation
  const criteria: PasswordCriteria = {
    hasMinLength: password.length >= 8,
    hasUpperAndLower: /[a-z]/.test(password) && /[A-Z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSpecialChar: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password),
  };

  const strengthCount = Object.values(criteria).filter(Boolean).length;
  const strengthTier =
    password.length === 0
      ? 'empty'
      : strengthCount <= 1
      ? 'weak'
      : strengthCount === 2
      ? 'fair'
      : strengthCount === 3
      ? 'good'
      : 'strong';

  // Completion action: Toast + View Transition
  const handleSuccessTransition = (name: string) => {
    showToast({
      message: `Welcome back, ${name}!`,
      type: 'success',
      duration: 3500,
    });

    const finish = () => {
      onSuccess?.();
    };

    if (typeof document !== 'undefined' && 'startViewTransition' in document) {
      (document as any).startViewTransition(() => {
        finish();
      });
    } else {
      finish();
    }
  };

  // Human-readable Firebase Error Formatter
  const parseFirebaseError = (
    err: unknown
  ): { message: string; showSwitchToSignIn?: boolean; code?: string; unauthorizedDomain?: string } => {
    const authErr = err as { code?: string; message?: string };
    const code = authErr?.code || '';
    const raw = authErr?.message || (err instanceof Error ? err.message : String(err));
    const currentHost = typeof window !== 'undefined' ? window.location.hostname : 'current domain';

    // 1. Domain Authorization for OAuth
    if (code === 'auth/unauthorized-domain' || raw.includes('auth/unauthorized-domain')) {
      return {
        code: 'auth/unauthorized-domain',
        unauthorizedDomain: currentHost,
        message: `Domain unauthorized for Google Sign-In (auth/unauthorized-domain): The host "${currentHost}" is not listed in your Firebase Authorized Domains. To resolve this, open Firebase Console > Authentication > Settings > Authorized domains, and add "${currentHost}".`,
      };
    }

    // 2. Popup Blocker
    if (code === 'auth/popup-blocked' || raw.includes('auth/popup-blocked')) {
      return {
        code: 'auth/popup-blocked',
        message:
          'Popup blocked by browser (auth/popup-blocked): The Google sign-in window was blocked. Please allow popups for this site in your browser address bar/settings and try again.',
      };
    }

    // 3. User closed popup before completion
    if (code === 'auth/popup-closed-by-user' || raw.includes('auth/popup-closed-by-user')) {
      return {
        code: 'auth/popup-closed-by-user',
        message:
          'Google Sign-In cancelled (auth/popup-closed-by-user): The sign-in window was closed before completion. Please try again.',
      };
    }

    // 4. Cancelled popup request (another popup already active)
    if (code === 'auth/cancelled-popup-request' || raw.includes('auth/cancelled-popup-request')) {
      return {
        code: 'auth/cancelled-popup-request',
        message:
          'Request cancelled (auth/cancelled-popup-request): Another sign-in window was already active. Please use the open popup.',
      };
    }

    // 5. Operation not allowed / Google provider disabled
    if (code === 'auth/operation-not-allowed' || raw.includes('auth/operation-not-allowed')) {
      return {
        code: 'auth/operation-not-allowed',
        message:
          'Provider disabled (auth/operation-not-allowed): Google sign-in is not enabled in Firebase Console (Authentication > Sign-in method).',
      };
    }

    // 6. Account exists with different credential
    if (
      code === 'auth/account-exists-with-different-credential' ||
      raw.includes('auth/account-exists-with-different-credential')
    ) {
      return {
        code: 'auth/account-exists-with-different-credential',
        showSwitchToSignIn: true,
        message:
          'Account exists (auth/account-exists-with-different-credential): An account already exists with this email using password sign-in. Please log in with your email and password.',
      };
    }

    // 7. Auth domain configuration error
    if (code === 'auth/auth-domain-config-required' || raw.includes('auth/auth-domain-config-required')) {
      return {
        code: 'auth/auth-domain-config-required',
        message:
          'Configuration error (auth/auth-domain-config-required): The Firebase authDomain configuration is missing or invalid.',
      };
    }

    // 8. Credentials error
    if (
      code === 'auth/wrong-password' ||
      code === 'auth/invalid-credential' ||
      raw.includes('auth/wrong-password') ||
      raw.includes('auth/invalid-credential')
    ) {
      return {
        code: code || 'auth/invalid-credential',
        message: 'Incorrect email or password. Please verify your credentials or reset your password.',
      };
    }

    // 9. User not found
    if (code === 'auth/user-not-found' || raw.includes('auth/user-not-found')) {
      return {
        code: 'auth/user-not-found',
        message: 'No account found with this email. Would you like to create an account instead?',
      };
    }

    // 10. Email in use
    if (code === 'auth/email-already-in-use' || raw.includes('auth/email-already-in-use')) {
      return {
        code: 'auth/email-already-in-use',
        message: 'This email is already registered. Please sign in instead.',
        showSwitchToSignIn: true,
      };
    }

    // 11. Rate limit / too many requests
    if (code === 'auth/too-many-requests' || raw.includes('auth/too-many-requests')) {
      setLockoutTimer(30);
      return {
        code: 'auth/too-many-requests',
        message:
          'Too many failed login attempts (auth/too-many-requests). For your security, this account is temporarily locked for 30 seconds.',
      };
    }

    // 12. Network error
    if (code === 'auth/network-request-failed' || raw.includes('auth/network-request-failed')) {
      return {
        code: 'auth/network-request-failed',
        message:
          'Network offline (auth/network-request-failed): Unable to connect to Firebase servers. Please check your internet connection and try again.',
      };
    }

    // 13. Invalid email
    if (code === 'auth/invalid-email' || raw.includes('auth/invalid-email')) {
      return {
        code: 'auth/invalid-email',
        message: 'Please enter a valid email address (e.g., researcher@university.edu).',
      };
    }

    // 14. Weak password
    if (code === 'auth/weak-password' || raw.includes('auth/weak-password')) {
      return {
        code: 'auth/weak-password',
        message: 'Password is too weak. Please use at least 8 characters with numbers and symbols.',
      };
    }

    // 15. User disabled
    if (code === 'auth/user-disabled' || raw.includes('auth/user-disabled')) {
      return {
        code: 'auth/user-disabled',
        message: 'Account suspended (auth/user-disabled): This account has been disabled.',
      };
    }

    // 16. Internal error (often third-party script/cookie/popup blocker or network proxy)
    if (code === 'auth/internal-error' || raw.includes('auth/internal-error')) {
      return {
        code: 'auth/internal-error',
        message:
          'Google Sign-In could not initialize (auth/internal-error). Please ensure popups and Google authentication scripts (apis.google.com) are not blocked by browser privacy extensions, or sign in with email and password.',
      };
    }

    return {
      code,
      message: code ? `Authentication error (${code}): ${raw}` : raw,
    };
  };

  // Field validation on blur
  const validateEmail = () => {
    const val = email.trim();
    if (!val) {
      setEmailError('Email is required.');
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
      setEmailError('Please enter a valid email address.');
      return false;
    }
    setEmailError(null);
    return true;
  };

  const validatePassword = () => {
    if (!password) {
      setPasswordError('Password is required.');
      return false;
    }
    if (activeTab === 'signup' && strengthCount < 2) {
      setPasswordError('Please choose a password of at least "fair" strength.');
      return false;
    }
    setPasswordError(null);
    return true;
  };

  const validateConfirmPassword = () => {
    if (activeTab === 'signup') {
      if (!confirmPassword) {
        setConfirmPasswordError('Please confirm your password.');
        return false;
      }
      if (confirmPassword !== password) {
        setConfirmPasswordError('Passwords do not match.');
        return false;
      }
    }
    setConfirmPasswordError(null);
    return true;
  };

  const validateTerms = () => {
    if (activeTab === 'signup' && !agreedToTerms) {
      setTermsError('You must agree to the Terms of Service and Privacy Policy.');
      return false;
    }
    setTermsError(null);
    return true;
  };

  // Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutTimer > 0) return;

    setGeneralError(null);
    setUnauthorizedDomain(null);

    const isEmailValid = validateEmail();
    const isPassValid = validatePassword();
    const isConfirmValid = validateConfirmPassword();
    const isTermsValid = validateTerms();

    if (!isEmailValid || !isPassValid || !isConfirmValid || !isTermsValid) {
      triggerShake();
      return;
    }

    setIsSubmitting(true);

    try {
      if (activeTab === 'signin') {
        await signIn(email.trim(), password, rememberMe);
        setFailedAttempts(0);
        const name = email.split('@')[0];
        handleSuccessTransition(name);
      } else {
        // Sign up
        await signUp(email.trim(), password, fullName.trim() || undefined, rememberMe);
        setFailedAttempts(0);
        setRegisteredEmail(email.trim());
        setShowVerificationScreen(true);
      }
    } catch (err: unknown) {
      const parsed = parseFirebaseError(err);
      console.error('[DocuMind Auth] Form sign-in failed:', {
        code: parsed.code || 'unknown',
        mode: activeTab,
      });
      setGeneralError(parsed.message);
      triggerShake();

      if (activeTab === 'signin') {
        const newFailed = failedAttempts + 1;
        setFailedAttempts(newFailed);
        if (newFailed >= 5) {
          setLockoutTimer(30);
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Google Sign-In Handler
  const handleGoogleSignIn = async () => {
    if (lockoutTimer > 0) return;
    setGeneralError(null);
    setUnauthorizedDomain(null);
    setIsSubmitting(true);

    try {
      await signInWithGoogle(rememberMe);
      const current = auth?.currentUser;
      const name = current?.displayName || current?.email?.split('@')[0] || 'Researcher';
      handleSuccessTransition(name);
    } catch (err: unknown) {
      const parsed = parseFirebaseError(err);
      console.error('[DocuMind Auth] Google Sign-In encountered error:', {
        code: parsed.code || 'unknown',
        message: parsed.message,
        hostname: typeof window !== 'undefined' ? window.location.hostname : undefined,
      });
      setGeneralError(parsed.message);
      if (parsed.unauthorizedDomain) {
        setUnauthorizedDomain(parsed.unauthorizedDomain);
      }
      triggerShake();
    } finally {
      setIsSubmitting(false);
    }
  };

  // Continue as Guest Handler
  const handleGuestLogin = () => {
    continueAsGuest();
    showToast({
      message: 'Operating in local Guest mode. Documents are saved only in this browser.',
      type: 'info',
    });
    handleSuccessTransition('Guest');
  };

  // Send Password Reset
  const handleSendPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotPasswordEmail.trim()) {
      showToast({ message: 'Please enter your email address.', type: 'error' });
      return;
    }

    try {
      await resetPassword(forgotPasswordEmail.trim());
      setForgotPasswordSuccess(true);
      setForgotPasswordTimer(60);
      showToast({ message: 'Password reset link sent to your email!', type: 'success' });
    } catch (err: unknown) {
      const parsed = parseFirebaseError(err);
      showToast({ message: parsed.message, type: 'error' });
    }
  };

  // Resend Verification Email
  const handleResendVerification = async () => {
    try {
      await sendVerification();
      setVerificationResendTimer(60);
      showToast({ message: 'Verification link resent! Check your inbox.', type: 'success' });
    } catch (err: unknown) {
      const parsed = parseFirebaseError(err);
      showToast({ message: parsed.message, type: 'error' });
    }
  };

  // Check if email has been verified via user.reload()
  const handleCheckEmailVerified = async () => {
    setIsCheckingVerification(true);
    try {
      if (auth?.currentUser) {
        await auth.currentUser.reload();
        if (auth.currentUser.emailVerified) {
          showToast({ message: 'Email confirmed! Welcome to DocuMind.', type: 'success' });
          handleSuccessTransition(auth.currentUser.displayName || registeredEmail.split('@')[0]);
          return;
        }
      }
      showToast({
        message: 'Email not verified yet. Please click the link in your inbox.',
        type: 'info',
      });
    } catch (err: unknown) {
      showToast({ message: 'Failed to reload session state.', type: 'error' });
    } finally {
      setIsCheckingVerification(false);
    }
  };

  // Switch to sign in with prefilled email
  const handleSwitchToSignIn = () => {
    setActiveTab('signin');
    setGeneralError(null);
    setUnauthorizedDomain(null);
  };

  return (
    <div className="min-h-screen w-full bg-[var(--canvas)] text-[var(--text)] flex flex-col items-center justify-center px-4 py-8 font-sans selection:bg-[var(--accent-soft)] selection:text-[var(--text)]">
      {/* Accessibility live announcement region */}
      <div id={errorLiveId} aria-live="polite" className="sr-only">
        {generalError || emailError || passwordError || confirmPasswordError || termsError}
      </div>

      <div className="w-full max-w-[400px]">
        {/* Brand Wordmark above centered card */}
        <div className="mb-6 text-center">
          <div
            className="select-none inline-block"
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: '26px',
              letterSpacing: '-0.01em',
              lineHeight: 1.2,
              color: 'var(--text)',
            }}
          >
            DocuMind
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1.5">
            Ask questions about your PDFs. Every answer cites the page.
          </p>
          <p className="text-[14px] text-[var(--text-muted)] text-center mt-1">
            Built by Parth Sharma to check every answer against the page it came from.
          </p>
          {void targetTabName}
        </div>

        {/* Centered Auth Card */}
        <div
          className={`w-full bg-[var(--surface)] rounded-[8px] p-6 sm:p-7 border border-[var(--border)] ${
            isShaking ? 'animate-shake' : ''
          }`}
        >
          {/* Brute-force Lockout Alert */}
          {lockoutTimer > 0 && (
            <div className="mb-5 p-3.5 rounded-[6px] bg-[var(--danger-soft)] border border-[var(--danger)] text-[var(--danger)] text-xs flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[var(--danger)]" />
              <div className="flex-1">
                <p className="font-semibold">Security Lockout Active</p>
                <p className="text-[11px] text-[var(--text)] mt-0.5">
                  Too many failed attempts. Login unlocked in{' '}
                  <span className="font-mono font-bold text-[var(--danger)]">{lockoutTimer}s</span>.
                </p>
              </div>
            </div>
          )}

          {/* Email Verification Screen (If just signed up) */}
          {showVerificationScreen ? (
            <div className="text-center py-2 space-y-4">
              <div className="w-12 h-12 rounded-[6px] bg-[var(--surface-subtle)] text-[var(--accent)] flex items-center justify-center mx-auto border border-[var(--border)]">
                <Mail className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-[var(--text)]">Verify Your Email</h3>
                <p className="text-xs text-[var(--text-muted)] mt-1.5 leading-relaxed">
                  We sent a confirmation link to <strong className="text-[var(--text)]">{registeredEmail}</strong>.
                  Please click the link in your inbox to enable cloud sync.
                </p>
              </div>

              <div className="space-y-2.5 pt-2">
                <Button
                  type="button"
                  onClick={handleCheckEmailVerified}
                  isLoading={isCheckingVerification}
                  className="w-full"
                >
                  I've verified my email
                </Button>

                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={verificationResendTimer > 0}
                  className="w-full py-2.5 px-4 rounded-[6px] bg-transparent border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {verificationResendTimer > 0
                    ? `Resend available in ${verificationResendTimer}s`
                    : 'Resend verification link'}
                </button>

                <button
                  type="button"
                  onClick={() => handleSuccessTransition(registeredEmail.split('@')[0])}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] hover:underline pt-1 block mx-auto cursor-pointer"
                >
                  Continue to Workspace (local mode active)
                </button>
              </div>
            </div>
          ) : isForgotPasswordOpen ? (
            /* Forgot Password Inline Panel */
            <div className="py-1 space-y-4">
              <div>
                <h3 className="text-lg font-semibold text-[var(--text)]">Reset Password</h3>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Enter your email address and we'll send you a password reset link.
                </p>
              </div>

              {forgotPasswordSuccess ? (
                <div className="p-3.5 rounded-[6px] bg-[var(--success-soft)] border border-[var(--success)] text-[var(--success)] text-xs space-y-2">
                  <div className="font-semibold">
                    <span>Check your inbox</span>
                  </div>
                  <p className="text-[11px] text-[var(--text)]">
                    If an account exists for {forgotPasswordEmail}, you will receive a reset email shortly.
                  </p>
                  {forgotPasswordTimer > 0 ? (
                    <p className="text-[10px] text-[var(--text-muted)] font-mono">
                      Resend link available in {forgotPasswordTimer}s
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSendPasswordReset}
                      className="text-xs text-[var(--accent)] hover:underline font-semibold cursor-pointer"
                    >
                      Resend reset link
                    </button>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSendPasswordReset} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[var(--text)]">
                      Email address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        required
                        value={forgotPasswordEmail}
                        onChange={(e) => setForgotPasswordEmail(e.target.value)}
                        placeholder="researcher@university.edu"
                        className="w-full bg-[var(--canvas)] border border-[var(--border-strong)] rounded-[6px] py-2.5 pl-9 pr-3 text-xs text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--focus)] focus:border-[var(--focus)] transition-colors placeholder:text-[var(--text-muted)]/60"
                      />
                    </div>
                  </div>

                  <Button type="submit" className="w-full">
                    Send Reset Link
                  </Button>
                </form>
              )}

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => setIsForgotPasswordOpen(false)}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] hover:underline cursor-pointer"
                >
                  ← Back to Sign in
                </button>
              </div>
            </div>
          ) : (
            /* Main Form */
            <div className="space-y-5">
              {/* Segmented Toggle */}
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-2 p-1 bg-[var(--surface-subtle)] rounded-[6px] border border-[var(--border-strong)]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'signin'}
                  onClick={() => {
                    setActiveTab('signin');
                    setGeneralError(null);
                    setUnauthorizedDomain(null);
                  }}
                  className={`py-1.5 text-xs font-semibold text-center rounded-[4px] transition-colors cursor-pointer ${
                    activeTab === 'signin'
                      ? 'bg-[var(--surface)] text-[var(--text)] border border-[var(--border-strong)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)] border border-transparent'
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'signup'}
                  onClick={() => {
                    setActiveTab('signup');
                    setGeneralError(null);
                    setUnauthorizedDomain(null);
                  }}
                  className={`py-1.5 text-xs font-semibold text-center rounded-[4px] transition-colors cursor-pointer ${
                    activeTab === 'signup'
                      ? 'bg-[var(--surface)] text-[var(--text)] border border-[var(--border-strong)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)] border border-transparent'
                  }`}
                >
                  Create account
                </button>
              </div>

              {/* Continue with Google */}
              {isFirebaseConfigured && (
                <div>
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={isSubmitting || lockoutTimer > 0}
                    className="w-full py-2.5 px-4 rounded-[6px] border border-[var(--border-strong)] bg-transparent text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-subtle)] transition-colors flex items-center justify-center gap-2.5 disabled:opacity-50 cursor-pointer"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </button>

                  <div className="relative my-4 text-center">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-[var(--border)]" />
                    </div>
                    <span className="relative px-3 bg-[var(--surface)] text-[11px] font-medium text-[var(--text-muted)]">
                      or use email
                    </span>
                  </div>
                </div>
              )}

              {/* General Error Banner */}
              {generalError && (
                <div className="p-3.5 rounded-[6px] bg-[var(--danger-soft)] border border-[var(--danger)] text-[var(--danger)] text-xs flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="flex-1 space-y-2">
                    <p className="leading-relaxed">{generalError}</p>
                    {unauthorizedDomain && (
                      <div className="pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(unauthorizedDomain);
                            showToast({
                              message: `Copied "${unauthorizedDomain}" to clipboard.`,
                              type: 'success',
                            });
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-[var(--danger-soft)] hover:bg-[color-mix(in_srgb,var(--danger)_18%,transparent)] border border-[var(--danger)] text-[11px] font-mono font-semibold text-[var(--text)] cursor-pointer transition-colors"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy domain: {unauthorizedDomain}</span>
                        </button>
                      </div>
                    )}
                    {generalError.includes('already registered') && (
                      <button
                        type="button"
                        onClick={handleSwitchToSignIn}
                        className="mt-1 text-[11px] font-semibold text-[var(--accent)] hover:underline block cursor-pointer"
                      >
                        Switch to Sign in →
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Email + Password Form */}
              <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
                {/* Full name field (Sign up only) */}
                {activeTab === 'signup' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-name"
                      className="block text-xs font-semibold text-[var(--text)]"
                    >
                      Full name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-name"
                        type="text"
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Dr. Eleanor Vance"
                        className="w-full bg-[var(--canvas)] border border-[var(--border-strong)] rounded-[6px] py-2.5 pl-9 pr-3 text-xs text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--focus)] focus:border-[var(--focus)] transition-colors placeholder:text-[var(--text-muted)]/60"
                      />
                    </div>
                  </div>
                )}

                {/* Email field */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-email"
                    className="block text-xs font-semibold text-[var(--text)]"
                  >
                    Email address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-email"
                      ref={emailInputRef}
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onBlur={validateEmail}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (emailError) setEmailError(null);
                      }}
                      placeholder="researcher@university.edu"
                      className={`w-full bg-[var(--canvas)] border rounded-[6px] py-2.5 pl-9 pr-3 text-xs text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--focus)] focus:border-[var(--focus)] transition-colors placeholder:text-[var(--text-muted)]/60 ${
                        emailError
                          ? 'border-[var(--danger)]'
                          : 'border-[var(--border-strong)]'
                      }`}
                    />
                  </div>
                  {emailError && (
                    <p className="text-[11px] text-[var(--danger)] pt-0.5">{emailError}</p>
                  )}
                </div>

                {/* Password field */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-semibold text-[var(--text)]"
                    >
                      Password
                    </label>
                    {activeTab === 'signin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setForgotPasswordEmail(email);
                          setIsForgotPasswordOpen(true);
                        }}
                        className="text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={activeTab === 'signin' ? 'current-password' : 'new-password'}
                      required
                      value={password}
                      onBlur={validatePassword}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (passwordError) setPasswordError(null);
                      }}
                      placeholder="••••••••"
                      className={`w-full bg-[var(--canvas)] border rounded-[6px] py-2.5 pl-9 pr-9 text-xs text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--focus)] focus:border-[var(--focus)] transition-colors placeholder:text-[var(--text-muted)]/60 ${
                        passwordError
                          ? 'border-[var(--danger)]'
                          : 'border-[var(--border-strong)]'
                      }`}
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {passwordError && (
                    <p className="text-[11px] text-[var(--danger)] pt-0.5">{passwordError}</p>
                  )}
                </div>

                {/* Password Strength Meter (Sign Up Only) */}
                {activeTab === 'signup' && (
                  <div className="p-3 bg-[var(--surface-subtle)] rounded-[6px] border border-[var(--border-strong)] space-y-2">
                    {/* 4 segments meter */}
                    <div className="flex items-center gap-1.5">
                      <div
                        className={`h-1.5 flex-1 rounded-[2px] transition-colors ${
                          strengthTier !== 'empty'
                            ? strengthTier === 'weak'
                              ? 'bg-[var(--danger)]'
                              : strengthTier === 'fair'
                              ? 'bg-[var(--warning)]'
                              : 'bg-[var(--success)]'
                            : 'bg-[color-mix(in_srgb,var(--text-muted)_20%,transparent)]'
                        }`}
                      />
                      <div
                        className={`h-1.5 flex-1 rounded-[2px] transition-colors ${
                          ['fair', 'good', 'strong'].includes(strengthTier)
                            ? strengthTier === 'fair'
                              ? 'bg-[var(--warning)]'
                              : 'bg-[var(--success)]'
                            : 'bg-[color-mix(in_srgb,var(--text-muted)_20%,transparent)]'
                        }`}
                      />
                      <div
                        className={`h-1.5 flex-1 rounded-[2px] transition-colors ${
                          ['good', 'strong'].includes(strengthTier)
                            ? 'bg-[var(--success)]'
                            : 'bg-[color-mix(in_srgb,var(--text-muted)_20%,transparent)]'
                        }`}
                      />
                      <div
                        className={`h-1.5 flex-1 rounded-[2px] transition-colors ${
                          strengthTier === 'strong'
                            ? 'bg-[var(--success)]'
                            : 'bg-[color-mix(in_srgb,var(--text-muted)_20%,transparent)]'
                        }`}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10px] mono">
                      <span className="text-[var(--text-muted)]">Password strength:</span>
                      <span
                        className={`font-bold capitalize ${
                          strengthTier === 'weak'
                            ? 'text-[var(--danger)]'
                            : strengthTier === 'fair'
                            ? 'text-[var(--warning)]'
                            : strengthTier === 'good' || strengthTier === 'strong'
                            ? 'text-[var(--success)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {strengthTier === 'empty' ? 'Enter password' : strengthTier}
                      </span>
                    </div>

                    {/* Live criteria checklist */}
                    <div className="grid grid-cols-2 gap-1 pt-1 text-[10px]">
                      <span
                        className={`flex items-center gap-1 ${
                          criteria.hasMinLength ? 'text-[var(--success)] font-semibold' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {criteria.hasMinLength ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                        8+ characters
                      </span>
                      <span
                        className={`flex items-center gap-1 ${
                          criteria.hasUpperAndLower ? 'text-[var(--success)] font-semibold' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {criteria.hasUpperAndLower ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                        Upper & lower
                      </span>
                      <span
                        className={`flex items-center gap-1 ${
                          criteria.hasNumber ? 'text-[var(--success)] font-semibold' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {criteria.hasNumber ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                        Number (0-9)
                      </span>
                      <span
                        className={`flex items-center gap-1 ${
                          criteria.hasSpecialChar ? 'text-[var(--success)] font-semibold' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {criteria.hasSpecialChar ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                        Symbol (!@#$)
                      </span>
                    </div>
                  </div>
                )}

                {/* Confirm Password field (Sign Up Only) */}
                {activeTab === 'signup' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-confirm-password"
                      className="block text-xs font-semibold text-[var(--text)]"
                    >
                      Confirm password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={confirmPassword}
                        onBlur={validateConfirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          if (confirmPasswordError) setConfirmPasswordError(null);
                        }}
                        placeholder="••••••••"
                        className={`w-full bg-[var(--canvas)] border rounded-[6px] py-2.5 pl-9 pr-9 text-xs text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--focus)] focus:border-[var(--focus)] transition-colors placeholder:text-[var(--text-muted)]/60 ${
                          confirmPasswordError
                            ? 'border-[var(--danger)]'
                            : 'border-[var(--border-strong)]'
                        }`}
                      />
                      <button
                        type="button"
                        aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {confirmPasswordError && (
                      <p className="text-[11px] text-[var(--danger)] pt-0.5">{confirmPasswordError}</p>
                    )}
                  </div>
                )}

                {/* Remember Me Toggle (Sign in) OR Terms Checkbox (Sign up) */}
                {activeTab === 'signin' ? (
                  <div className="flex items-center justify-between pt-0.5">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-[var(--text-muted)] select-none">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={rememberMe}
                        onClick={() => setRememberMe(!rememberMe)}
                        className={`w-9 h-5 rounded-[6px] transition-colors relative flex items-center p-0.5 cursor-pointer ${
                          rememberMe ? 'bg-[var(--accent)]' : 'bg-[color-mix(in_srgb,var(--text-muted)_30%,transparent)]'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-[4px] bg-white transition-transform duration-200 ${
                            rememberMe ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                      <span>Remember me</span>
                    </label>
                  </div>
                ) : (
                  <div className="pt-0.5">
                    <label className="flex items-start gap-2 cursor-pointer text-[11px] text-[var(--text-muted)] select-none">
                      <input
                        type="checkbox"
                        checked={agreedToTerms}
                        onChange={(e) => {
                          setAgreedToTerms(e.target.checked);
                          if (termsError) setTermsError(null);
                        }}
                        className="mt-0.5 rounded-[4px] border-[var(--text-muted)] text-[var(--accent)] focus:ring-[var(--focus)] cursor-pointer"
                      />
                      <span>
                        I agree to the{' '}
                        <button
                          type="button"
                          onClick={() => setActiveLegalModal('terms')}
                          className="text-[var(--accent)] font-semibold hover:underline cursor-pointer"
                        >
                          Terms of Service
                        </button>{' '}
                        and{' '}
                        <button
                          type="button"
                          onClick={() => setActiveLegalModal('privacy')}
                          className="text-[var(--accent)] font-semibold hover:underline cursor-pointer"
                        >
                          Privacy Policy
                        </button>
                        .
                      </span>
                    </label>
                    {termsError && (
                      <p className="text-[11px] text-[var(--danger)] pt-1">{termsError}</p>
                    )}
                  </div>
                )}

                {/* Submit Button */}
                <Button
                  type="submit"
                  disabled={isSubmitting || lockoutTimer > 0}
                  isLoading={isSubmitting}
                  rightIcon={!isSubmitting ? <ArrowRight className="w-4 h-4" /> : undefined}
                  className="w-full mt-2"
                >
                  {activeTab === 'signin' ? 'Sign In' : 'Create Account'}
                </Button>
              </form>

              {/* Continue as Guest Button */}
              <div className="pt-3 border-t border-[var(--border)] text-center">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleGuestLogin}
                  leftIcon={<Laptop className="w-3.5 h-3.5 text-[var(--accent)]" />}
                  className="w-full"
                >
                  Continue as guest (data stays on this device)
                </Button>
                <p className="text-[11px] text-[var(--text-muted)] mt-2 leading-relaxed">
                  Work locally without an account. Your documents stay in this browser.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      <Modal
        isOpen={Boolean(activeLegalModal)}
        onClose={() => setActiveLegalModal(null)}
        title={activeLegalModal === 'terms' ? 'Terms of Service' : 'Privacy Policy & Data Security'}
        maxWidth="lg"
        footer={
          <Button variant="primary" size="sm" onClick={() => setActiveLegalModal(null)}>
            Understood
          </Button>
        }
      >
        {activeLegalModal === 'terms' ? (
          <div className="text-xs text-[var(--text-muted)] space-y-3 leading-relaxed">
            <p>
              <strong>1. Ownership &amp; Research License:</strong> You retain full copyright and ownership
              over all PDF documents, research notes, and answers created within DocuMind.
            </p>
            <p>
              <strong>2. Local-First Guarantees:</strong> In Guest Mode, zero documents, vector embeddings,
              or conversation messages leave your browser device. All indexing is performed locally in browser storage.
            </p>
            <p>
              <strong>3. Cloud Sync Terms:</strong> When signed into a registered account with a verified email,
              your documents and chat threads are synchronized strictly to your private account storage.
            </p>
            <p>
              <strong>4. Fair Use &amp; Rate Limiting:</strong> Account rate limits are enforced per user
              to protect service reliability.
            </p>
          </div>
        ) : (
          <div className="text-xs text-[var(--text-muted)] space-y-3 leading-relaxed">
            <div className="p-3 rounded-[8px] bg-[var(--accent-soft)] border border-[color-mix(in_srgb,var(--accent)_25%,transparent)] text-[var(--text)] font-medium flex items-center gap-1.5">
              <Lock size={14} className="text-[var(--accent)] shrink-0" />
              <span>Cloud &amp; Answer Generation Boundaries:</span>
            </div>
            <p>
              <strong>What is stored in the Cloud:</strong> When signed in, your account profile,
              document metadata, PDF files, extracted passages, and private conversations are saved to your account.
            </p>
            <p>
              <strong>What is sent for answer generation:</strong> Only your question, recent conversation turns,
              and the top retrieved document passages are sent over encrypted TLS.
            </p>
            <p>
              <strong>Zero Training on User Data:</strong> Neither your documents nor your questions are used
              to train public foundation models.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
};
