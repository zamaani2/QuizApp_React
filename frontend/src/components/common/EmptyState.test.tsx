import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EmptyState } from './EmptyState';

describe('EmptyState Primitive', () => {
  it('renders region with title and accessible label', () => {
    render(<EmptyState title="No quizzes found" description="Try refining your filter criteria." />);

    const region = screen.getByRole('region', { name: 'No quizzes found' });
    expect(region).toBeInTheDocument();
    expect(region).toHaveClass('core-empty-state');
    expect(screen.getByText('No quizzes found')).toHaveClass('core-empty-state__title');
    expect(screen.getByText('Try refining your filter criteria.')).toHaveClass('core-empty-state__description');
  });

  it('renders custom icon and action button when provided', () => {
    render(
      <EmptyState
        title="No students registered"
        icon={<span data-testid="custom-icon">🎓</span>}
        action={<button type="button">Add Student</button>}
      />
    );

    expect(screen.getByTestId('custom-icon')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Student' })).toBeInTheDocument();
  });
});
