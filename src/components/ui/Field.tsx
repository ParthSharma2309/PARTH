import React, { useId } from 'react';

interface BaseFieldProps {
  label?: string;
  hideLabel?: boolean;
  helperText?: string;
  error?: string;
}

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement>,
    BaseFieldProps {
  leftIcon?: React.ReactNode;
  rightElement?: React.ReactNode;
}

export const Input: React.FC<InputProps> = ({
  label,
  hideLabel = false,
  helperText,
  error,
  leftIcon,
  rightElement,
  className = '',
  id,
  'aria-describedby': ariaDescribedBy,
  ...props
}) => {
  const generatedId = useId();
  const inputId = id || generatedId;
  const helperId = `${inputId}-helper`;
  const errorId = `${inputId}-error`;
  const describedBy =
    [ariaDescribedBy, error ? errorId : helperText ? helperId : undefined]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className={
            hideLabel
              ? 'sr-only'
              : 'block text-xs font-sans font-semibold text-[var(--text-muted)]'
          }
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {leftIcon && (
          <div className="absolute left-3 text-[var(--text-muted)] pointer-events-none flex items-center">
            {leftIcon}
          </div>
        )}
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`w-full min-h-[44px] bg-[var(--surface)] text-[var(--text)] font-sans text-sm rounded-[6px] border ${
            error
              ? 'border-[var(--danger)] focus-visible:outline-2 focus-visible:outline-[var(--danger)]'
              : 'border-[var(--border-strong)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--focus)]'
          } transition-colors duration-150 placeholder:text-[var(--text-muted)] disabled:opacity-60 disabled:bg-[var(--surface-subtle)] ${
            leftIcon ? 'pl-10' : 'px-3.5'
          } ${rightElement ? 'pr-10' : 'pr-3.5'} py-2 ${className}`}
          {...props}
        />
        {rightElement && (
          <div className="absolute right-2.5 flex items-center">{rightElement}</div>
        )}
      </div>
      {error ? (
        <p id={errorId} className="text-xs text-[var(--danger)] font-sans" role="alert">
          {error}
        </p>
      ) : helperText ? (
        <p id={helperId} className="text-xs text-[var(--text-muted)] font-sans">
          {helperText}
        </p>
      ) : null}
    </div>
  );
};

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement>,
    BaseFieldProps {}

export const Textarea: React.FC<TextareaProps> = ({
  label,
  hideLabel = false,
  helperText,
  error,
  className = '',
  id,
  'aria-describedby': ariaDescribedBy,
  ...props
}) => {
  const generatedId = useId();
  const inputId = id || generatedId;
  const helperId = `${inputId}-helper`;
  const errorId = `${inputId}-error`;
  const describedBy =
    [ariaDescribedBy, error ? errorId : helperText ? helperId : undefined]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className={
            hideLabel
              ? 'sr-only'
              : 'block text-xs font-sans font-semibold text-[var(--text-muted)]'
          }
        >
          {label}
        </label>
      )}
      <textarea
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`w-full min-h-[88px] bg-[var(--surface)] text-[var(--text)] font-sans text-sm rounded-[6px] border ${
          error
            ? 'border-[var(--danger)] focus-visible:outline-2 focus-visible:outline-[var(--danger)]'
            : 'border-[var(--border-strong)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--focus)]'
        } transition-colors duration-150 placeholder:text-[var(--text-muted)] disabled:opacity-60 disabled:bg-[var(--surface-subtle)] px-3.5 py-2.5 ${className}`}
        {...props}
      />
      {error ? (
        <p id={errorId} className="text-xs text-[var(--danger)] font-sans" role="alert">
          {error}
        </p>
      ) : helperText ? (
        <p id={helperId} className="text-xs text-[var(--text-muted)] font-sans">
          {helperText}
        </p>
      ) : null}
    </div>
  );
};

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement>,
    BaseFieldProps {
  children: React.ReactNode;
}

export const Select: React.FC<SelectProps> = ({
  label,
  hideLabel = false,
  helperText,
  error,
  className = '',
  id,
  children,
  'aria-describedby': ariaDescribedBy,
  ...props
}) => {
  const generatedId = useId();
  const inputId = id || generatedId;
  const helperId = `${inputId}-helper`;
  const errorId = `${inputId}-error`;
  const describedBy =
    [ariaDescribedBy, error ? errorId : helperText ? helperId : undefined]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className={
            hideLabel
              ? 'sr-only'
              : 'block text-xs font-sans font-semibold text-[var(--text-muted)]'
          }
        >
          {label}
        </label>
      )}
      <select
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`w-full min-h-[44px] bg-[var(--surface)] text-[var(--text)] font-sans text-sm rounded-[6px] border ${
          error
            ? 'border-[var(--danger)] focus-visible:outline-2 focus-visible:outline-[var(--danger)]'
            : 'border-[var(--border-strong)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--focus)]'
        } transition-colors duration-150 disabled:opacity-60 disabled:bg-[var(--surface-subtle)] px-3 py-2 cursor-pointer ${className}`}
        {...props}
      >
        {children}
      </select>
      {error ? (
        <p id={errorId} className="text-xs text-[var(--danger)] font-sans" role="alert">
          {error}
        </p>
      ) : helperText ? (
        <p id={helperId} className="text-xs text-[var(--text-muted)] font-sans">
          {helperText}
        </p>
      ) : null}
    </div>
  );
};
