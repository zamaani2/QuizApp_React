import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Check, CircleAlert } from 'lucide-react';
import { cn } from '../../lib/utils';

export type OptionCardStatus = 'correct' | 'incorrect';

export interface OptionCardProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  status?: OptionCardStatus;
  leading?: ReactNode;
  trailing?: ReactNode;
}

export const OptionCard = ({
  selected = false,
  status,
  leading,
  trailing,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: OptionCardProps) => (
  <button
    {...props}
    type={type}
    disabled={disabled}
    aria-pressed={selected}
    className={cn(
      'flex min-h-12 w-full items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left text-sm text-card-foreground shadow-sm transition-colors hover:border-primary/50 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none',
      selected && 'border-primary bg-primary/5 ring-1 ring-primary/30',
      status === 'correct' && 'border-success/50 bg-success-background text-success',
      status === 'incorrect' && 'border-danger/50 bg-danger-background text-danger',
      className,
    )}
  >
    {leading && <span className="inline-flex shrink-0">{leading}</span>}
    <span className="min-w-0 flex-1">{children}</span>
    {status === 'correct' && (
      <>
        <span className="core-visually-hidden">Correct answer</span>
        {trailing ?? <Check aria-hidden="true" className="size-4 shrink-0" />}
      </>
    )}
    {status === 'incorrect' && (
      <>
        <span className="core-visually-hidden">Incorrect answer</span>
        {trailing ?? <CircleAlert aria-hidden="true" className="size-4 shrink-0" />}
      </>
    )}
    {!status && trailing}
  </button>
);
