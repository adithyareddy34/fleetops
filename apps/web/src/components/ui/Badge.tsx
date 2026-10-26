import React from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  status?: string;
  variant?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
}

export function Badge({ status, variant, className, children, ...props }: BadgeProps) {
  let computedVariant = variant || 'neutral';

  if (status) {
    const s = status.toUpperCase();
    if (['AVAILABLE', 'COMPLETED', 'PAID', 'APPROVED'].includes(s)) {
      computedVariant = 'success';
    } else if (['RENTED', 'IN_PROGRESS', 'ACTIVE', 'STAFF'].includes(s)) {
      computedVariant = 'info';
    } else if (['MAINTENANCE', 'REJECTED', 'CANCELLED', 'OVERDUE', 'UNPAID', 'DISPUTED'].includes(s)) {
      computedVariant = 'danger';
    } else if (['PENDING_APPROVAL', 'SCHEDULED', 'PARTIALLY_PAID', 'ADMIN', 'DRAFT'].includes(s)) {
      computedVariant = 'warning';
    } else {
      computedVariant = 'neutral';
    }
  }

  const styles = {
    neutral: 'bg-slate-100 text-slate-700 border-slate-200',
    success: 'bg-emerald-50 text-emerald-800 border-emerald-200 font-medium',
    warning: 'bg-amber-50 text-amber-800 border-amber-200 font-medium',
    danger: 'bg-rose-50 text-rose-800 border-rose-200 font-medium',
    info: 'bg-sky-50 text-sky-800 border-sky-200 font-medium',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold tracking-wide border uppercase',
        styles[computedVariant],
        className
      )}
      {...props}
    >
      {children || (status ? status.replace(/_/g, ' ') : '')}
    </span>
  );
}
