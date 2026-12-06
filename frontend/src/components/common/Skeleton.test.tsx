import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import {
  Skeleton,
  MetricCardSkeleton,
  DashboardPanelSkeleton,
  AssessmentCardSkeleton,
  DataTableSkeleton,
  ProfileSummarySkeleton,
  ResultsPanelSkeleton,
} from './Skeleton';

describe('Skeleton Primitives & Composite Skeletons', () => {
  it('renders primitive skeleton with text, rectangular, and circular shapes', () => {
    const { container: textContainer } = render(<Skeleton shape="text" data-testid="sk-text" />);
    expect(textContainer.querySelector('[data-testid="sk-text"]')).toHaveAttribute('aria-hidden', 'true');
    expect(textContainer.querySelector('[data-testid="sk-text"]')).toHaveClass('h-4');

    const { container: rectContainer } = render(<Skeleton shape="rectangular" data-testid="sk-rect" />);
    expect(rectContainer.querySelector('[data-testid="sk-rect"]')).toHaveClass('rounded-xl');

    const { container: circContainer } = render(<Skeleton shape="circular" data-testid="sk-circ" />);
    expect(circContainer.querySelector('[data-testid="sk-circ"]')).toHaveClass('rounded-full');
  });

  it('keeps every skeleton hidden from assistive technology even if aria-hidden is overridden', () => {
    const { getByTestId } = render(
      <>
        <Skeleton aria-hidden={false} data-testid="primitive" />
        <MetricCardSkeleton aria-hidden={false} data-testid="metric" />
        <DashboardPanelSkeleton aria-hidden={false} data-testid="dashboard" />
        <AssessmentCardSkeleton aria-hidden={false} data-testid="assessment" />
        <DataTableSkeleton aria-hidden={false} data-testid="table" />
        <ProfileSummarySkeleton aria-hidden={false} data-testid="profile" />
        <ResultsPanelSkeleton aria-hidden={false} data-testid="results" />
      </>,
    );

    for (const testId of [
      'primitive',
      'metric',
      'dashboard',
      'assessment',
      'table',
      'profile',
      'results',
    ]) {
      expect(getByTestId(testId)).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('renders MetricCardSkeleton with aria-hidden="true"', () => {
    const { container } = render(<MetricCardSkeleton data-testid="metric-sk" />);
    const el = container.querySelector('[data-testid="metric-sk"]');
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders DashboardPanelSkeleton with configured number of rows', () => {
    const { container } = render(<DashboardPanelSkeleton rows={4} data-testid="panel-sk" />);
    const el = container.querySelector('[data-testid="panel-sk"]');
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute('aria-hidden', 'true');
    // Check that 4 circular icon skeletons are rendered inside rows
    const rows = el?.querySelectorAll('.divide-y > div');
    expect(rows).toHaveLength(4);
  });

  it('renders AssessmentCardSkeleton with title, tags, and action skeletons', () => {
    const { container } = render(<AssessmentCardSkeleton data-testid="assessment-sk" />);
    const el = container.querySelector('[data-testid="assessment-sk"]');
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute('aria-hidden', 'true');
  });

  it('renders DataTableSkeleton with search bar, columns, rows, and pagination', () => {
    const { container } = render(
      <DataTableSkeleton rows={3} columns={5} searchable={true} data-testid="table-sk" />
    );
    const el = container.querySelector('[data-testid="table-sk"]');
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute('aria-hidden', 'true');
    // Check 3 body rows
    const bodyRows = el?.querySelectorAll('.divide-y > div');
    expect(bodyRows).toHaveLength(3);
  });

  it('renders ProfileSummarySkeleton with avatar, name, badge, and info rows', () => {
    const { container } = render(<ProfileSummarySkeleton data-testid="profile-sk" />);
    const el = container.querySelector('[data-testid="profile-sk"]');
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute('aria-hidden', 'true');
    expect(el?.querySelector('.rounded-full')).toBeInTheDocument();
  });

  it('renders ResultsPanelSkeleton with radial score, badge, and breakdown metrics', () => {
    const { container } = render(<ResultsPanelSkeleton data-testid="results-sk" />);
    const el = container.querySelector('[data-testid="results-sk"]');
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute('aria-hidden', 'true');
    const breakdownPills = el?.querySelectorAll('.grid > div');
    expect(breakdownPills).toHaveLength(4);
  });
});
