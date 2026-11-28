import { LoaderCircle } from 'lucide-react';
import type { ButtonHTMLAttributes, FC, ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { Button as UiButton } from '../ui/button';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'success'
  | 'danger'
  | 'warning'
  | 'info'
  | 'outline-primary'
  | 'outline-secondary'
  | 'outline-danger'
  | 'outline-light'
  | 'link';

export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  asChild?: boolean;
  children?: ReactNode;
}

const uiSize: Record<ButtonSize, 'sm' | 'default' | 'lg'> = {
  sm: 'sm',
  md: 'default',
  lg: 'lg',
};

export const Button: FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  children,
  className,
  disabled,
  type = 'button',
  asChild = false,
  ...rest
}) => (
  <UiButton
    {...rest}
    type={asChild ? undefined : type}
    asChild={asChild}
    variant={variant}
    size={uiSize[size]}
    className={cn(
      'core-button',
      `core-button--${variant}`,
      size !== 'md' && `core-button--${size}`,
      className,
    )}
    disabled={disabled || loading}
    aria-busy={loading || undefined}
  >
    {asChild ? children : loading ? (
      <span className="inline-flex items-center gap-2" role="status">
        <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />
        <span className="core-visually-hidden">Loading...</span>
        <span>{children || 'Loading...'}</span>
      </span>
    ) : (
      <>
        {icon && <span aria-hidden="true" className="core-button__icon">{icon}</span>}
        {children}
      </>
    )}
  </UiButton>
);
