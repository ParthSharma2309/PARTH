import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';
import { Button } from './Button.tsx';

interface Props {
  children: ReactNode;
  pageName?: string;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(`ErrorBoundary caught an error in ${this.props.pageName || 'app'}:`, error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    if (this.props.onReset) {
      this.props.onReset();
    } else {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      const title = this.props.pageName
        ? `${this.props.pageName} encountered a problem`
        : 'Something went wrong';
      return (
        <div className="w-full min-h-[320px] flex items-center justify-center p-6 text-[var(--text)]">
          <div className="max-w-md w-full bg-[var(--surface)] border border-[var(--border)] rounded-[8px] p-6 sm:p-7 text-center">
            <div className="w-11 h-11 rounded-[8px] bg-[var(--danger-soft)] text-[var(--danger)] flex items-center justify-center mx-auto mb-3">
              <AlertCircle size={22} aria-hidden="true" />
            </div>
            <h2 className="font-semibold text-base text-[var(--text)] mb-1">{title}</h2>
            <p className="text-xs text-[var(--text-muted)] mb-4 leading-relaxed">
              This view could not finish loading. Your saved documents and notes on this device remain intact.
            </p>
            {this.state.error?.message && (
              <div className="bg-[var(--surface-subtle)] border border-[var(--border)] p-2.5 rounded-[6px] text-[11px] font-mono text-[var(--text)] text-left mb-4 max-h-24 overflow-y-auto break-words">
                {this.state.error.message}
              </div>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={this.handleReset}
              leftIcon={<RotateCcw size={14} />}
            >
              Try again
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
