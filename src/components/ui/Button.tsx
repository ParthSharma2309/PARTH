import React from 'react';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  leftIcon,
  rightIcon,
  className = '',
  disabled,
  type = 'button',
  ...props
}) => {
  const baseStyles =
    'inline-flex items-center justify-center font-sans font-semibold rounded-[6px] whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] disabled:opacity-50 disabled:pointer-events-none cursor-pointer select-none shrink-0';

  const variantStyles: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--on-accent)] border border-transparent',
    secondary:
      'bg-[var(--surface)] hover:bg-[var(--surface-subtle)] text-[var(--text)] border border-[var(--border-strong)]',
    outline:
      'bg-transparent hover:bg-[var(--surface-subtle)] text-[var(--text)] border border-[var(--border-strong)]',
    ghost:
      'bg-transparent hover:bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text)] border border-transparent',
    danger:
      'bg-[var(--danger)] hover:brightness-95 text-[#FFFDFC] dark:text-[#151512] border border-transparent',
  };

  const sizeStyles: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'min-h-[44px] md:min-h-[40px] px-3 py-1.5 text-[13px] gap-1.5',
    md: 'min-h-[44px] md:min-h-[40px] px-4 py-2 text-[14px] gap-2',
    lg: 'min-h-[44px] px-5 py-2.5 text-[15px] gap-2',
  };

  return (
    <button
      type={type}
      className={`${baseStyles} ${variantStyles[variant]} ${sizeStyles[size]} ${className}`}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
      ) : (
        leftIcon && <span className="shrink-0 inline-flex items-center">{leftIcon}</span>
      )}
      <span>{children}</span>
      {!isLoading && rightIcon && (
        <span className="shrink-0 inline-flex items-center">{rightIcon}</span>
      )}
    </button>
  );
};

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  'aria-label': string;
  tooltip?: string;
  variant?: 'ghost' | 'secondary' | 'danger' | 'primary';
  size?: 'sm' | 'md';
  children: React.ReactNode;
}

export const IconButton: React.FC<IconButtonProps> = ({
  'aria-label': ariaLabel,
  tooltip,
  variant = 'ghost',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...props
}) => {
  const variantStyles: Record<NonNullable<IconButtonProps['variant']>, string> = {
    ghost:
      'bg-transparent hover:bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text)] border border-transparent',
    secondary:
      'bg-[var(--surface)] hover:bg-[var(--surface-subtle)] text-[var(--text)] border border-[var(--border-strong)]',
    danger:
      'bg-transparent hover:bg-[var(--danger-soft)] text-[var(--text-muted)] hover:text-[var(--danger)] border border-transparent',
    primary:
      'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--on-accent)] border border-transparent',
  };

  const sizeStyles =
    size === 'sm'
      ? 'min-w-[44px] min-h-[44px] md:min-w-[40px] md:min-h-[40px] p-2'
      : 'min-w-[44px] min-h-[44px] md:min-w-[40px] md:min-h-[40px] p-2.5';

  return (
    <button
      type={type}
      aria-label={ariaLabel}
      title={tooltip || ariaLabel}
      className={`group/iconbtn relative inline-flex items-center justify-center rounded-[6px] whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] disabled:opacity-50 disabled:pointer-events-none cursor-pointer select-none shrink-0 ${variantStyles[variant]} ${sizeStyles} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};
