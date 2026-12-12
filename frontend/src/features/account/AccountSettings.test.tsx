import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountSettings } from './AccountSettings';
import { useAuth } from '../../auth';

const changePassword = vi.fn();

vi.mock('../../auth', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../../api/me', () => ({
  changePassword: (...args: unknown[]) => changePassword(...args),
}));

describe('AccountSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue({
      data: null,
      loading: false,
      error: null,
      refetch: async () => {},
    });
  });

  it('submits the current and new password and reports success', async () => {
    changePassword.mockResolvedValue({ success: true, message: 'Password changed successfully.' });
    render(<AccountSettings />);

    fireEvent.click(screen.getByRole('button', { name: 'Show current password' }));
    expect(screen.getByLabelText('Current password')).toHaveAttribute('type', 'text');
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'old-password' } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new-password' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'new-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    await waitFor(() => expect(changePassword).toHaveBeenCalledWith('old-password', 'new-password'));
    expect(await screen.findByText('Password changed successfully.')).toBeInTheDocument();
  });

  it('does not send mismatched password confirmation', () => {
    render(<AccountSettings />);

    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'old-password' } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new-password' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'different' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    expect(changePassword).not.toHaveBeenCalled();
    expect(screen.getByText('New password and confirmation do not match.')).toBeInTheDocument();
  });

  it('does not ask for the temporary password after a fresh forced-change login', async () => {
    vi.mocked(useAuth).mockReturnValue({
      data: {
        user: {
          id: 1,
          username: 'temporary-user',
          email: 'temporary@example.test',
          first_name: '',
          last_name: '',
          full_name: 'Temporary User',
          role: 'student',
          is_superadmin: false,
          must_change_password: true,
        },
        password_change: { current_password_required: false },
        school: null,
        profile: {
          type: 'student',
          id: 1,
          teacher_id: null,
          student_id: null,
          department: null,
          current_class: null,
        },
        ui_preferences: { theme: 'academic' },
      },
      loading: false,
      error: null,
      refetch: async () => {},
    });
    changePassword.mockResolvedValue({ success: true, message: 'Password changed successfully.' });
    render(<AccountSettings />);

    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show new password' }));
    expect(screen.getByLabelText('New password')).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText('Confirm new password')).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show confirm new password' }));
    expect(screen.getByLabelText('Confirm new password')).toHaveAttribute('type', 'text');
    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'Strong-New-Password-1003!' },
    });
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'Strong-New-Password-1003!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    await waitFor(() =>
      expect(changePassword).toHaveBeenCalledWith('', 'Strong-New-Password-1003!')
    );
  });
});
