import { Clock3 } from 'lucide-react';
import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export type TimerPillStatus = 'normal' | 'warning' | 'critical';

export interface TimerPillProps extends HTMLAttributes<HTMLSpanElement> {
  value: string;
  label?: string;
  dateTime?: string;
  status?: TimerPillStatus;
}

const statusClasses: Record<TimerPillStatus, string> = {
  normal: 'border-border bg-muted-background text-foreground',
  warning: 'border-warning/30 bg-warning-background text-warning',
  critical: 'border-danger/30 bg-danger-background text-danger',
};

export const TimerPill = ({
  value,
  label = 'Time remaining',
  dateTime,
  status = 'normal',
  className,
  ...props
}: TimerPillProps) => (
  <span
    {...props}
    role="timer"
    aria-label={props['aria-label'] ?? `${label}: ${value}`}
    className={cn(
      'inline-flex min-h-9 items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold tabular-nums',
      statusClasses[status],
      className,
    )}
  >
    <Clock3 aria-hidden="true" className="size-4" />
    <time dateTime={dateTime}>{value}</time>
  </span>
);
