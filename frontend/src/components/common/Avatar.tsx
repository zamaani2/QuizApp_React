import { useState } from 'react';
import type { HTMLAttributes, ReactEventHandler, ReactNode } from 'react';
import { cn } from '../../lib/utils';

export type AvatarSize = 'sm' | 'md' | 'lg';

export interface AvatarProps extends HTMLAttributes<HTMLSpanElement> {
  src?: string;
  alt?: string;
  name?: string;
  size?: AvatarSize;
  fallback?: ReactNode;
  onImageError?: ReactEventHandler<HTMLImageElement>;
}

const sizeClasses: Record<AvatarSize, string> = {
  sm: 'size-8 text-xs',
  md: 'size-10 text-sm',
  lg: 'size-12 text-base',
};

const initialsFor = (name?: string) =>
  name
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase() || '?';

export const Avatar = ({
  src,
  alt,
  name,
  size = 'md',
  fallback,
  onImageError,
  className,
  'aria-label': ariaLabel,
  ...props
}: AvatarProps) => {
  const [failedSrc, setFailedSrc] = useState<string>();
  const imageFailed = failedSrc === src;
  const accessibleName = alt || name || ariaLabel;

  return (
    <span
      {...props}
      role={accessibleName ? 'img' : undefined}
      aria-label={accessibleName}
      aria-hidden={accessibleName ? undefined : true}
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-muted-foreground',
        sizeClasses[size],
        className,
      )}
    >
      {src && !imageFailed ? (
        <img
          src={src}
          alt=""
          aria-hidden="true"
          className="size-full object-cover"
          onError={(event) => {
            setFailedSrc(src);
            onImageError?.(event);
          }}
        />
      ) : (
        <span aria-hidden="true">{fallback ?? initialsFor(name)}</span>
      )}
    </span>
  );
};
