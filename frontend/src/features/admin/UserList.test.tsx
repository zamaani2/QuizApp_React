import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserList } from './UserList';
import type { DownloadedFile } from '../../api/client';

const fetchUsers = vi.fn();
const bulkResetUserPasswords = vi.fn();
const generateTemporaryPasswords = vi.fn();
const fetchSuperadminSchools = vi.fn();
const saveDownloadedFile = vi.fn();

const readBlobText = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
  reader.onerror = () => reject(reader.error || new Error('Unable to read test CSV.'));
  reader.readAsText(blob);
});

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
    vi.resetAllMocks();
    fetchUsers.mockResolvedValue({
      results: sampleUsers,
      count: 2,
      total_pages: 1,
    });
  });

  const manyUsers = Array.from({ length: 120 }, (_, index) => {
    const id = 100 + index;
    return {
      id,
      username: `user${id}`,
      email: `user${id}@example.com`,
      full_name: `User ${id}`,
      role: 'student' as const,
      is_active: true,
      last_login: null,
      school: { id: 5, name: 'Springfield Academy', school_code: 'SPA-01' },
    };
  });

  const csvFileFor = (ids: number[]): DownloadedFile => ({
    blob: new Blob([
      `username,full_name,role,class,temporary_password\n${ids
        .map((id) => `user${id},User ${id},student,,Temp${id}`)
        .join('\n')}\n`,
    ], { type: 'text/csv' }),
    filename: 'springfield_temporary_passwords.csv',
  });

  const selectUsersAcrossThreePages = async () => {
    for (let pageIndex = 0; pageIndex < 3; pageIndex += 1) {
      fireEvent.click(screen.getByRole('button', { name: /Select all \d+ rows on this page/ }));
      if (pageIndex < 2) {
        fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
        await waitFor(() => {
          expect(screen.getByText(`User ${manyUsers[(pageIndex + 1) * 50].id}`)).toBeInTheDocument();
        });
      }
    }

    fireEvent.click(screen.getByRole('button', { name: 'Generate temporary passwords (120)' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Generate temporary passwords' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Generate and download CSV' }));
    await waitFor(() => {
      expect(generateTemporaryPasswords).toHaveBeenCalledTimes(2);
      expect(screen.getByText('Generated 50 of 120')).toBeInTheDocument();
    });
  };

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
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Alice Student' }));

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
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Alice Student' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Bob Teacher' }));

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
      expect(saveDownloadedFile).toHaveBeenCalledWith(expect.objectContaining({
        filename: mockFile.filename,
      }));
    });

    await waitFor(() => {
      expect(
        screen.getByText(/temporary passwords generated for 2 user\(s\)\. csv downloaded\./i)
      ).toBeInTheDocument();
    });

    const downloadedFile = saveDownloadedFile.mock.calls[0][0] as DownloadedFile;
    expect(await readBlobText(downloadedFile.blob)).toContain('student1,Alice Student,student,1Science,Ab3Xk9Lm2Q');
  });

  it('uses the entered custom temporary password for the selected users', async () => {
    const customPassword = 'Custom-Temporary-Password-928!';
    generateTemporaryPasswords.mockResolvedValue(csvFileFor([10, 20]));
    render(<UserList />);

    await waitFor(() => expect(screen.getByText('Alice Student')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Alice Student' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Bob Teacher' }));
    fireEvent.click(screen.getByRole('button', { name: 'Generate temporary passwords (2)' }));

    fireEvent.change(
      screen.getByLabelText('Custom temporary password for all selected users (optional)'),
      { target: { value: customPassword } }
    );
    fireEvent.click(screen.getByRole('button', { name: 'Set and download CSV' }));

    await waitFor(() => {
      expect(generateTemporaryPasswords).toHaveBeenCalledWith([10, 20], 5, customPassword);
    });
    expect(await screen.findByText(/custom temporary password set for 2 user\(s\)\. csv downloaded\./i)).toBeInTheDocument();
  });

  it('keeps the custom password dialog open when the server rejects the password', async () => {
    generateTemporaryPasswords.mockRejectedValueOnce(new Error('Choose a stronger temporary password.'));
    render(<UserList />);

    await waitFor(() => expect(screen.getByText('Alice Student')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Alice Student' }));
    fireEvent.click(screen.getByRole('button', { name: 'Generate temporary passwords (1)' }));
    fireEvent.change(
      screen.getByLabelText('Custom temporary password for all selected users (optional)'),
      { target: { value: 'short' } }
    );
    fireEvent.click(screen.getByRole('button', { name: 'Set and download CSV' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a stronger temporary password.');
    expect(screen.getByRole('heading', { name: 'Generate temporary passwords' })).toBeInTheDocument();
    expect(screen.getByLabelText('Custom temporary password for all selected users (optional)')).toHaveValue('short');
  });

  it('generates sequential batches of 50 and merges them into one CSV', async () => {
    let resolveSecondBatch: (file: DownloadedFile) => void = () => {};
    const secondBatch = new Promise<DownloadedFile>((resolve) => {
      resolveSecondBatch = resolve;
    });
    generateTemporaryPasswords
      .mockResolvedValueOnce(csvFileFor(manyUsers.slice(0, 50).map((user) => user.id)))
      .mockReturnValueOnce(secondBatch)
      .mockResolvedValueOnce(csvFileFor(manyUsers.slice(100).map((user) => user.id)));
    fetchUsers.mockResolvedValue({
      results: manyUsers,
      count: manyUsers.length,
      total_pages: 1,
    });

    render(<UserList />);
    await waitFor(() => expect(screen.getByText('User 100')).toBeInTheDocument());
    await selectUsersAcrossThreePages();

    await waitFor(() => {
      expect(generateTemporaryPasswords).toHaveBeenNthCalledWith(
        2,
        manyUsers.slice(50, 100).map((user) => user.id),
        5
      );
    });
    expect(generateTemporaryPasswords).toHaveBeenCalledTimes(2);

    resolveSecondBatch(csvFileFor(manyUsers.slice(50, 100).map((user) => user.id)));
    await waitFor(() => {
      expect(generateTemporaryPasswords).toHaveBeenCalledTimes(3);
      expect(saveDownloadedFile).toHaveBeenCalledTimes(1);
    });
    const downloadedFile = saveDownloadedFile.mock.calls[0][0] as DownloadedFile;
    const csvRows = (await readBlobText(downloadedFile.blob)).trim().split(/\r?\n/);
    expect(csvRows).toHaveLength(121);
    expect(csvRows[1]).toBe('user100,User 100,student,,Temp100');
    expect(csvRows[120]).toBe('user219,User 219,student,,Temp219');
  }, 20000);

  it('downloads completed rows and lists remaining user IDs when a batch fails', async () => {
    generateTemporaryPasswords
      .mockResolvedValueOnce(csvFileFor(manyUsers.slice(0, 50).map((user) => user.id)))
      .mockRejectedValueOnce(new Error('Second batch failed.'));
    fetchUsers.mockResolvedValue({
      results: manyUsers,
      count: manyUsers.length,
      total_pages: 1,
    });

    render(<UserList />);
    await waitFor(() => expect(screen.getByText('User 100')).toBeInTheDocument());
    await selectUsersAcrossThreePages();

    const remainingIds = manyUsers.slice(50).map((user) => user.id);
    await waitFor(() => {
      expect(screen.getByText(new RegExp(
        `Users still needing passwords \\(IDs\\): ${remainingIds.join(', ')}\\.`
      ))).toBeInTheDocument();
      expect(saveDownloadedFile).toHaveBeenCalledTimes(1);
    });
    const downloadedFile = saveDownloadedFile.mock.calls[0][0] as DownloadedFile;
    const csvRows = (await readBlobText(downloadedFile.blob)).trim().split(/\r?\n/);
    expect(csvRows).toHaveLength(51);
    expect(generateTemporaryPasswords).toHaveBeenCalledTimes(2);
  }, 20000);
});
