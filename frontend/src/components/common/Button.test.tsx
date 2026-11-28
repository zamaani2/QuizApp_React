import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { FormEvent } from 'react';
import { Button } from './Button';
import { Button as UiButton } from '../ui/button';

describe('Button Primitive', () => {
  it('renders children and applies variant class', () => {
    render(<Button variant="danger">Delete Quiz</Button>);
    const btn = screen.getByRole('button', { name: /delete quiz/i });
    expect(btn).toBeInTheDocument();
    expect(btn).toHaveClass('core-button--danger');
  });

  it('renders loading spinner and disables button when loading', () => {
    render(<Button loading>Submit</Button>);
    const btn = screen.getByRole('button');
    expect(btn).toBeDisabled();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByText('Submit')).toBeInTheDocument();
  });

  it('calls onClick when clicked', () => {
    const handleClick = vi.fn();
    render(<Button onClick={handleClick}>Click Me</Button>);
    fireEvent.click(screen.getByRole('button', { name: /click me/i }));
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it('does not call onClick when disabled', () => {
    const handleClick = vi.fn();
    render(<Button disabled onClick={handleClick}>Disabled</Button>);
    fireEvent.click(screen.getByRole('button', { name: /disabled/i }));
    expect(handleClick).not.toHaveBeenCalled();
  });

  it('defaults to a non-submitting button while preserving an explicit submit type', () => {
    const handleSubmit = vi.fn((event: FormEvent<HTMLFormElement>) => event.preventDefault());
    render(
      <form onSubmit={handleSubmit}>
        <Button>Action</Button>
        <Button type="submit">Save</Button>
      </form>,
    );

    expect(screen.getByRole('button', { name: 'Action' })).toHaveAttribute('type', 'button');
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'submit');
    fireEvent.click(screen.getByRole('button', { name: 'Action' }));
    expect(handleSubmit).not.toHaveBeenCalled();
  });

  it('gives the UI button primitive a safe native default and hides decorative icons', () => {
    render(
      <>
        <UiButton>Primitive action</UiButton>
        <Button aria-label="Refresh" icon={<span data-testid="refresh-icon">↻</span>} />
        <Button asChild variant="primary">
          <a href="/student/quizzes">Browse quizzes</a>
        </Button>
      </>,
    );

    expect(screen.getByRole('button', { name: 'Primitive action' })).toHaveAttribute(
      'type',
      'button',
    );
    expect(screen.getByRole('button', { name: 'Refresh' })).toContainElement(
      screen.getByTestId('refresh-icon').parentElement,
    );
    expect(screen.getByTestId('refresh-icon').parentElement).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('link', { name: 'Browse quizzes' })).not.toHaveAttribute('type');
  });
});
