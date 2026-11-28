import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Avatar } from './Avatar';
import { OptionCard } from './OptionCard';
import { Progress } from './Progress';

describe('shared UI primitives', () => {
  it('renders an accessible initials fallback after an avatar image fails', () => {
    render(<Avatar src="/missing-avatar.png" name="Ada Lovelace" />);

    const avatar = screen.getByRole('img', { name: 'Ada Lovelace' });
    fireEvent.error(avatar.querySelector('img')!);

    expect(screen.getByText('AL')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Ada Lovelace' })).toBeInTheDocument();
  });

  it('retries the image when the avatar source changes after a failure', () => {
    const { rerender, container } = render(<Avatar src="/missing-avatar.png" name="Ada Lovelace" />);
    fireEvent.error(container.querySelector('img')!);

    rerender(<Avatar src="/new-avatar.png" name="Ada Lovelace" />);

    expect(container.querySelector('img')).toHaveAttribute('src', '/new-avatar.png');
  });

  it('clamps determinate progress to its accessible maximum', () => {
    render(<Progress label="Quiz completion" value={120} max={100} />);

    expect(screen.getByRole('progressbar', { name: 'Quiz completion' })).toHaveAttribute(
      'aria-valuenow',
      '100',
    );
  });

  it('treats a non-finite progress value as indeterminate and allows an explicit accessible label', () => {
    render(<Progress value={Number.NaN} aria-label="Saving quiz" />);

    const progress = screen.getByRole('progressbar', { name: 'Saving quiz' });
    expect(progress).not.toHaveAttribute('aria-valuenow');
  });

  it('exposes selected and disabled option-card states', () => {
    render(
      <OptionCard selected disabled>
        Option A
      </OptionCard>,
    );

    expect(screen.getByRole('button', { name: 'Option A' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Option A' })).toBeDisabled();
  });
});
