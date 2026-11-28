import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { Card } from './Card';

export interface StatCardTrend {
  label: string;
  direction?: 'up' | 'down' | 'neutral';
}

export interface StatCardProps {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  description?: ReactNode;
  trend?: StatCardTrend;
  className?: string;
}

const trendIcons = {
  up: ArrowUpRight,
  down: ArrowDownRight,
  neutral: Minus,
};

export const StatCard = ({
  label,
  value,
  icon,
  description,
  trend,
  className,
}: StatCardProps) => {
  const TrendIcon = trend ? trendIcons[trend.direction ?? 'neutral'] : null;

  return (
    <Card
      role="group"
      aria-label={label}
      className={cn('flex min-w-0 items-start justify-between gap-4 p-5', className)}
    >
      <div className="min-w-0">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <div className="mt-1 truncate text-2xl font-semibold tracking-tight">{value}</div>
        {description && <div className="mt-1 text-sm text-muted-foreground">{description}</div>}
        {trend && (
          <div className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
            {TrendIcon && <TrendIcon aria-hidden="true" className="size-4" />}
            {trend.label}
          </div>
        )}
      </div>
      {icon && (
        <span
          aria-hidden="true"
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
        >
          {icon}
        </span>
      )}
    </Card>
  );
};
