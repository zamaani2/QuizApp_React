import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export type CardProps = HTMLAttributes<HTMLDivElement>;

export const Card = ({ className, ...props }: CardProps) => (
  <div
    data-slot="card"
    className={cn(
      'core-card rounded-2xl border border-border bg-card text-card-foreground shadow-card',
      className,
    )}
    {...props}
  />
);

export const CardHeader = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => (
  <div
    data-slot="card-header"
    className={cn('core-card__header flex flex-col gap-1.5 border-b border-border p-5', className)}
    {...props}
  />
);

export const CardTitle = ({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) => (
  <h3
    data-slot="card-title"
    className={cn('text-base font-semibold leading-none tracking-tight', className)}
    {...props}
  />
);

export const CardDescription = ({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) => (
  <p
    data-slot="card-description"
    className={cn('text-sm text-muted-foreground', className)}
    {...props}
  />
);

export const CardContent = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => (
  <div
    data-slot="card-content"
    className={cn('core-card__body p-5', className)}
    {...props}
  />
);

export const CardFooter = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => (
  <div
    data-slot="card-footer"
    className={cn('core-card__footer flex items-center border-t border-border p-5', className)}
    {...props}
  />
);
