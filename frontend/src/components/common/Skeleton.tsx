import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export type SkeletonShape = 'text' | 'rectangular' | 'circular';

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  shape?: SkeletonShape;
}

const shapeClasses: Record<SkeletonShape, string> = {
  text: 'h-4 rounded-md',
  rectangular: 'rounded-xl',
  circular: 'aspect-square rounded-full',
};

export const Skeleton = ({
  className,
  shape = 'rectangular',
  ...props
}: SkeletonProps) => (
  <div
    {...props}
    aria-hidden="true"
    className={cn(
      'animate-pulse bg-[var(--qa-border-light,#e2e8f0)] dark:bg-[var(--qa-border,#1e3a5f)] motion-reduce:animate-none',
      shapeClasses[shape],
      className
    )}
  />
);

/**
 * MetricCardSkeleton matches the layout and dimensions of StatCard / .core-metric-card
 */
export interface MetricCardSkeletonProps extends HTMLAttributes<HTMLDivElement> {
  className?: string;
}

export const MetricCardSkeleton = ({ className, ...props }: MetricCardSkeletonProps) => (
  <div
    className={cn(
      'rounded-xl border border-[var(--qa-border,#e2e8f0)] bg-[var(--qa-surface,#ffffff)] p-5 shadow-xs',
      className
    )}
    aria-hidden="true"
    {...props}
  >
    <div className="flex items-center justify-between gap-2">
      <Skeleton className="h-4 w-24" />
      <Skeleton shape="circular" className="h-9 w-9" />
    </div>
    <div className="my-3">
      <Skeleton className="h-8 w-28" />
    </div>
    <Skeleton className="h-3 w-36" />
  </div>
);

/**
 * DashboardPanelSkeleton matches recent assessments, workflow, and activity panels
 */
export interface DashboardPanelSkeletonProps extends HTMLAttributes<HTMLDivElement> {
  rows?: number;
  className?: string;
}

export const DashboardPanelSkeleton = ({
  rows = 3,
  className,
  ...props
}: DashboardPanelSkeletonProps) => (
  <div
    className={cn(
      'rounded-xl border border-[var(--qa-border,#e2e8f0)] bg-[var(--qa-surface,#ffffff)] p-6 shadow-xs',
      className
    )}
    aria-hidden="true"
    {...props}
  >
    <div className="mb-5 flex items-center justify-between">
      <div className="space-y-1.5">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-3 w-56" />
      </div>
      <Skeleton className="h-8 w-20 rounded-md" />
    </div>
    <div className="divide-y divide-[var(--qa-border-light,#f1f5f9)]">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="flex items-center gap-3.5 py-3">
          <Skeleton shape="circular" className="h-9 w-9 flex-shrink-0" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-6 w-16 rounded-full flex-shrink-0" />
        </div>
      ))}
    </div>
  </div>
);

/**
 * AssessmentCardSkeleton matches Student & Teacher quiz cards
 */
export interface AssessmentCardSkeletonProps extends HTMLAttributes<HTMLDivElement> {
  className?: string;
}

export const AssessmentCardSkeleton = ({
  className,
  ...props
}: AssessmentCardSkeletonProps) => (
  <div
    className={cn(
      'rounded-xl border border-[var(--qa-border,#e2e8f0)] bg-[var(--qa-surface,#ffffff)] p-5 shadow-xs flex flex-col justify-between gap-4',
      className
    )}
    aria-hidden="true"
    {...props}
  >
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-3">
        <Skeleton className="h-5 w-3/5" />
        <Skeleton className="h-6 w-20 rounded-full" />
      </div>
      <Skeleton className="h-3.5 w-4/5" />
      <div className="flex items-center gap-2 pt-1.5">
        <Skeleton className="h-4 w-16 rounded-md" />
        <Skeleton className="h-4 w-20 rounded-md" />
        <Skeleton className="h-4 w-14 rounded-md" />
      </div>
    </div>
    <div className="flex items-center justify-between border-t border-[var(--qa-border-light,#f1f5f9)] pt-3">
      <Skeleton className="h-3.5 w-24" />
      <Skeleton className="h-9 w-28 rounded-lg" />
    </div>
  </div>
);

/**
 * DataTableSkeleton matches DataTable structure with search, headers, rows, and pagination
 */
export interface DataTableSkeletonProps extends HTMLAttributes<HTMLDivElement> {
  rows?: number;
  columns?: number;
  searchable?: boolean;
  className?: string;
}

export const DataTableSkeleton = ({
  rows = 5,
  columns = 4,
  searchable = true,
  className,
  ...props
}: DataTableSkeletonProps) => (
  <div
    className={cn('w-full space-y-4', className)}
    aria-hidden="true"
    {...props}
  >
    {searchable && (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-9 w-64 rounded-lg" />
        <Skeleton className="h-9 w-32 rounded-lg" />
      </div>
    )}
    <div className="overflow-hidden rounded-xl border border-[var(--qa-border,#e2e8f0)] bg-[var(--qa-surface,#ffffff)] shadow-xs">
      {/* Header row */}
      <div className="flex items-center gap-4 border-b border-[var(--qa-border,#e2e8f0)] bg-[var(--qa-surface-alt,#f8fafc)] p-3.5">
        {Array.from({ length: columns }).map((_, idx) => (
          <Skeleton
            key={idx}
            className={cn('h-4', idx === 0 ? 'w-1/3' : 'flex-1')}
          />
        ))}
      </div>
      {/* Body rows */}
      <div className="divide-y divide-[var(--qa-border-light,#f1f5f9)]">
        {Array.from({ length: rows }).map((_, rowIdx) => (
          <div key={rowIdx} className="flex items-center gap-4 p-3.5">
            {Array.from({ length: columns }).map((_, colIdx) => (
              <Skeleton
                key={colIdx}
                className={cn('h-4', colIdx === 0 ? 'w-1/3' : 'flex-1')}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
    {/* Pagination footer */}
    <div className="flex items-center justify-between pt-1">
      <Skeleton className="h-4 w-36" />
      <div className="flex gap-2">
        <Skeleton className="h-8 w-20 rounded-md" />
        <Skeleton className="h-8 w-20 rounded-md" />
      </div>
    </div>
  </div>
);

/**
 * ProfileSummarySkeleton matches user profile cards and student detail summaries
 */
export interface ProfileSummarySkeletonProps extends HTMLAttributes<HTMLDivElement> {
  className?: string;
}

export const ProfileSummarySkeleton = ({
  className,
  ...props
}: ProfileSummarySkeletonProps) => (
  <div
    className={cn(
      'rounded-xl border border-[var(--qa-border,#e2e8f0)] bg-[var(--qa-surface,#ffffff)] p-6 shadow-xs flex flex-col items-center text-center',
      className
    )}
    aria-hidden="true"
    {...props}
  >
    <Skeleton shape="circular" className="h-20 w-20 mb-3" />
    <Skeleton className="h-6 w-44 mb-1.5" />
    <Skeleton className="h-5 w-24 rounded-full mb-4" />
    <div className="w-full space-y-2.5 pt-3 border-t border-[var(--qa-border-light,#f1f5f9)]">
      <Skeleton className="h-4 w-3/4 mx-auto" />
      <Skeleton className="h-4 w-2/3 mx-auto" />
      <Skeleton className="h-4 w-4/5 mx-auto" />
    </div>
  </div>
);

/**
 * ResultsPanelSkeleton matches score summary and performance breakdown cards
 */
export interface ResultsPanelSkeletonProps extends HTMLAttributes<HTMLDivElement> {
  className?: string;
}

export const ResultsPanelSkeleton = ({
  className,
  ...props
}: ResultsPanelSkeletonProps) => (
  <div
    className={cn(
      'rounded-xl border border-[var(--qa-border,#e2e8f0)] bg-[var(--qa-surface,#ffffff)] p-6 shadow-xs text-center space-y-4',
      className
    )}
    aria-hidden="true"
    {...props}
  >
    <Skeleton shape="circular" className="h-24 w-24 mx-auto" />
    <div className="space-y-1">
      <Skeleton className="h-7 w-32 mx-auto" />
      <Skeleton className="h-4 w-48 mx-auto" />
    </div>
    <Skeleton className="h-6 w-24 rounded-full mx-auto" />
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-[var(--qa-border-light,#f1f5f9)]">
      {Array.from({ length: 4 }).map((_, idx) => (
        <div key={idx} className="p-3 rounded-lg bg-[var(--qa-surface-alt,#f8fafc)] space-y-1.5">
          <Skeleton className="h-3 w-16 mx-auto" />
          <Skeleton className="h-5 w-12 mx-auto" />
        </div>
      ))}
    </div>
  </div>
);
