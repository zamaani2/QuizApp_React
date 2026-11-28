import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export interface ProgressProps extends HTMLAttributes<HTMLDivElement> {
  value?: number | null;
  max?: number;
  label?: string;
}

export const Progress = ({
  value = 0,
  max = 100,
  label = 'Progress',
  className,
  'aria-label': ariaLabel,
  ...props
}: ProgressProps) => {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 100;
  const normalizedValue =
    value == null || !Number.isFinite(value)
      ? undefined
      : Math.min(Math.max(value, 0), safeMax);
  const percentage = normalizedValue == null ? undefined : (normalizedValue / safeMax) * 100;

  return (
    <div
      {...props}
      role="progressbar"
      aria-label={ariaLabel ?? label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={normalizedValue}
      className={cn('h-2 w-full overflow-hidden rounded-full bg-muted', className)}
    >
      <div
        className={cn(
          'h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none',
          percentage == null && 'w-2/5 animate-pulse motion-reduce:animate-none',
        )}
        style={percentage == null ? undefined : { width: `${percentage}%` }}
      />
    </div>
  );
};
