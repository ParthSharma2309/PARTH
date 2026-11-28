import React, { useState } from 'react';
import { Copy, Check, ShieldAlert, ArrowRight, RefreshCw, KeyRound } from 'lucide-react';
import { missingFirebaseKeys } from '../../lib/firebase.ts';
import { Button } from '../ui/Button.tsx';

interface FirebaseConfigErrorProps {
  onContinueAsGuest: () => void;
}

export const FirebaseConfigError: React.FC<FirebaseConfigErrorProps> = ({ onContinueAsGuest }) => {
  const [copied, setCopied] = useState(false);

  const envSnippet = `# Add your Firebase Client SDK configuration to .env:
VITE_FIREBASE_API_KEY="AIzaSy..."
VITE_FIREBASE_AUTH_DOMAIN="your-app.firebaseapp.com"
VITE_FIREBASE_PROJECT_ID="your-project-id"
VITE_FIREBASE_STORAGE_BUCKET="your-app.firebasestorage.app"
VITE_FIREBASE_MESSAGING_SENDER_ID="123456789012"
VITE_FIREBASE_APP_ID="1:123456789012:web:abcdef123456"`;

  const copyToClipboard = () => {
    navigator.clipboard.writeText(envSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[var(--canvas)] text-[var(--text)] flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[var(--surface)] border border-[var(--border)] rounded-[8px] p-6 sm:p-8">
        <div className="flex items-start gap-4 mb-6">
          <div className="w-11 h-11 rounded-[8px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0 border border-[var(--border)]">
            <ShieldAlert className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold leading-snug tracking-[-0.01em]">
              Cloud sync is not configured
            </h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Firebase credentials are required for account sign-in and syncing across devices. You can still use DocuMind locally on this browser.
            </p>
          </div>
        </div>

        <div className="bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[8px] p-4 mb-6">
          <h2 className="text-xs font-semibold text-[var(--accent)] flex items-center gap-2 mb-2 font-sans">
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            Missing environment variables
          </h2>
          <div className="flex flex-wrap gap-2">
            {missingFirebaseKeys.map((key) => (
              <span
                key={key}
                className="px-2.5 py-1 rounded-[4px] text-xs font-mono font-medium bg-[var(--surface)] text-[var(--text)] border border-[var(--border)]"
              >
                {key}
              </span>
            ))}
          </div>
        </div>

        <div className="mb-6">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-1.5 px-1">
            <span>
              Expected configuration in <code className="text-[var(--text)]">.env</code>:
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={copyToClipboard}
              leftIcon={copied ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
            >
              {copied ? 'Copied' : 'Copy template'}
            </Button>
          </div>
          <pre className="text-xs font-mono bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[8px] p-4 overflow-x-auto text-[var(--text)]">
            {envSnippet}
          </pre>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 border-t border-[var(--border)]">
          <Button
            variant="secondary"
            size="md"
            onClick={() => window.location.reload()}
            leftIcon={<RefreshCw className="w-4 h-4" />}
          >
            Reload after updating .env
          </Button>

          <Button
            variant="primary"
            size="md"
            onClick={onContinueAsGuest}
            rightIcon={<ArrowRight className="w-4 h-4" />}
          >
            Continue on this device
          </Button>
        </div>
      </div>
    </div>
  );
};
