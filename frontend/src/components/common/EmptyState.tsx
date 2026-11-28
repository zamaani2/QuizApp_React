import { AppIcon } from './AppIcon';
import { useId } from 'react';
import type { FC, ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export const EmptyState: FC<EmptyStateProps> = ({
  title,
  description,
  icon,
  action,
  className,
}) => {
  const titleId = useId();
  return (
    <section
      className={cn(
        'core-empty-state flex flex-col items-center justify-center gap-3 rounded-2xl p-8 text-center',
        className,
      )}
      role="region"
      aria-labelledby={titleId}
    >
      <div aria-hidden="true" className="core-empty-state__icon">
        {icon || <AppIcon name="inbox" aria-hidden="true" />}
      </div>
      <h3 id={titleId} className="core-empty-state__title text-base font-semibold text-foreground">
        {title}
      </h3>
      {description && (
        <p className="core-empty-state__description max-w-prose text-sm text-muted-foreground">
          {description}
        </p>
      )}
      {action && <div className="core-empty-state__action">{action}</div>}
    </section>
  );
};
