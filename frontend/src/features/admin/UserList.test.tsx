import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserList } from './UserList';

const fetchUsers = vi.fn();
const bulkResetUserPasswords = vi.fn();
const generateTemporaryPasswords = vi.fn();
const fetchSuperadminSchools = vi.fn();
const saveDownloadedFile = vi.fn();

vi.mock('../../auth', () => ({
  useAuth: () => ({
    data: {
      user: { id: 1, username: 'admin1', role: 'admin', full_name: 'Admin User' },
      school: { id: 5, name: 'Springfield Academy' },
    },
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock('../../api/admin', () => ({
  fetchUsers: (...args: unknown[]) => fetchUsers(...args),
  bulkResetUserPasswords: (...args: unknown[]) => bulkResetUserPasswords(...args),
  generateTemporaryPasswords: (...args: unknown[]) => generateTemporaryPasswords(...args),
  fetchSuperadminSchools: (...args: unknown[]) => fetchSuperadminSchools(...args),
  createUser: vi.fn(),
  updateUser: vi.fn(),
  deleteUser: vi.fn(),
}));

vi.mock('../../api/client', () => ({
  saveDownloadedFile: (...args: unknown[]) => saveDownloadedFile(...args),
}));

describe('UserList', () => {
  const sampleUsers = [
    {
      id: 10,
      username: 'student1',
      email: 'student1@example.com',
      full_name: 'Alice Student',
      role: 'student' as const,
      is_active: true,
      last_login: null,
      school: { id: 5, name: 'Springfield Academy', school_code: 'SPA-01' },
    },
    {
      id: 20,
      username: 'teacher1',
      email: 'teacher1@example.com',
      full_name: 'Bob Teacher',
      role: 'teacher' as const,
      is_active: true,
      last_login: null,
      school: { id: 5, name: 'Springfield Academy', school_code: 'SPA-01' },
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    fetchUsers.mockResolvedValue({
      results: sampleUsers,
      count: 2,
      total_pages: 1,
    });
  });

  it('renders user list and shows counts after bulk password reset', async () => {
    bulkResetUserPasswords.mockResolvedValue({
      sent: 1,
      skipped_no_email: 1,
      failed: 0,
      message: 'Password setup links sent for 1 user(s); 1 skipped (no email), 0 failed.',
    });

    render(<UserList />);

    await waitFor(() => {
      expect(screen.getByText('Alice Student')).toBeInTheDocument();
      expect(screen.getByText('Bob Teacher')).toBeInTheDocument();
    });

    // Select first user
    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[0]);

    // Bulk action buttons appear
    const resetButton = screen.getByRole('button', { name: /reset selected \(1\)/i });
    expect(resetButton).toBeInTheDocument();

    fireEvent.click(resetButton);

    // Confirm dialog opens
    expect(screen.getByRole('heading', { name: 'Reset selected users' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send reset links' }));

    await waitFor(() => {
      expect(bulkResetUserPasswords).toHaveBeenCalledWith([10], 5);
    });

    // Success message with truthful counts is displayed
    await waitFor(() => {
      expect(screen.getByText(/1 sent, 1 skipped without email, 0 failed/i)).toBeInTheDocument();
    });
  });

  it('generates temporary passwords and downloads CSV for selected users', async () => {
    const mockFile = {
      blob: new Blob(['username,full_name,role,class,temporary_password\nstudent1,Alice Student,student,1Science,Ab3Xk9Lm2Q'], {
        type: 'text/csv',
      }),
      filename: 'springfield_temporary_passwords.csv',
    };
    generateTemporaryPasswords.mockResolvedValue(mockFile);

    render(<UserList />);

    await waitFor(() => {
      expect(screen.getByText('Alice Student')).toBeInTheDocument();
    });

    // Select both users
    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[0]);
    fireEvent.click(checkboxes[1]);

    const tempPasswordButton = screen.getByRole('button', {
      name: /generate temporary passwords \(2\)/i,
    });
    expect(tempPasswordButton).toBeInTheDocument();

    fireEvent.click(tempPasswordButton);

    // Confirm dialog opens
    expect(screen.getByRole('heading', { name: 'Generate temporary passwords' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Generate and download CSV' }));

    await waitFor(() => {
      expect(generateTemporaryPasswords).toHaveBeenCalledWith([10, 20], 5);
      expect(saveDownloadedFile).toHaveBeenCalledWith(mockFile);
    });

    await waitFor(() => {
      expect(
        screen.getByText(/temporary passwords generated for 2 user\(s\)\. csv downloaded\./i)
      ).toBeInTheDocument();
    });
  });
});
