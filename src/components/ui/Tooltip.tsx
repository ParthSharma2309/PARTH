import React, { useState, useId, useEffect } from 'react';

export interface TooltipProps {
  content: React.ReactNode;
  children: React.ReactElement<React.HTMLAttributes<HTMLElement>>;
  placement?: 'top' | 'bottom';
  className?: string;
}

export const Tooltip: React.FC<TooltipProps> = ({
  content,
  children,
  placement = 'top',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  const placementClasses =
    placement === 'bottom' ? 'top-full mt-1.5' : 'bottom-full mb-1.5';

  return (
    <span
      className={`relative inline-flex ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {React.cloneElement(children, {
        'aria-describedby': open ? tooltipId : children.props['aria-describedby'],
      })}
      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          style={{ boxShadow: 'var(--shadow-menu)' }}
          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 ${placementClasses} z-50 px-2.5 py-1.5 rounded-[6px] bg-[var(--text)] text-[var(--canvas)] font-sans text-[11px] font-medium whitespace-nowrap`}
        >
          {content}
        </span>
      )}
    </span>
  );
};
