import React from 'react';

export interface PanelProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  variant?: 'paper' | 'subtle';
}

export const Panel: React.FC<PanelProps> = ({
  children,
  variant = 'paper',
  className = '',
  style,
  ...props
}) => {
  const bgClass =
    variant === 'subtle' ? 'bg-[var(--surface-subtle)]' : 'bg-[var(--surface)]';

  return (
    <div
      style={style}
      className={`p-5 sm:p-6 text-[var(--text)] ${bgClass} border border-[var(--border)] rounded-[8px] transition-colors duration-150 ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};
