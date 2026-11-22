import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export type BadgeVariant =
  | 'default'
  | 'primary'
  | 'secondary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'outline';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const variantClasses: Record<BadgeVariant, string> = {
  default: 'border-border bg-muted-background text-foreground',
  primary: 'border-transparent bg-primary text-primary-foreground',
  secondary: 'border-transparent bg-secondary text-secondary-foreground',
  success: 'border-success/30 bg-success-background text-success',
  warning: 'border-warning/30 bg-warning-background text-warning',
  danger: 'border-danger/30 bg-danger-background text-danger',
  info: 'border-info/30 bg-info-background text-info',
  outline: 'border-border bg-transparent text-foreground',
};

export const Badge = ({ className, variant = 'default', ...props }: BadgeProps) => (
  <span
    data-slot="badge"
    className={cn(
      'core-badge inline-flex min-h-6 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-none',
      variantClasses[variant],
      className,
    )}
    {...props}
  />
);
