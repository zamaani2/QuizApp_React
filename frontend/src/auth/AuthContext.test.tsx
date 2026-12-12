import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient, setOnUnauthorized } from '../api/client';
import { getCurrentUser } from '../api/me';
import type { CurrentUserResponse } from '../types';
import { AuthProvider, useAuth } from './AuthContext';
import { RoleGuard } from './RoleGuard';
import { redirectToLogin } from './loginRedirect';

vi.mock('../api/me', () => ({ getCurrentUser: vi.fn() }));
vi.mock('./loginRedirect', () => ({
  getCurrentPath: () =>
    `${window.location.pathname}${window.location.search}${window.location.hash}`,
  redirectToLogin: vi.fn(),
}));

const currentUser: CurrentUserResponse = {
  user: {
    id: 1,
    username: 'student1',
    email: 'student@example.test',
    first_name: 'Student',
    last_name: 'One',
    full_name: 'Student One',
    role: 'student',
    is_superadmin: false,
  },
  school: null,
  profile: {
    type: 'student',
    id: 1,
    teacher_id: null,
    student_id: 'STU-1',
    department: null,
    current_class: null,
  },
  ui_preferences: { theme: 'academic' },
};

const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');

const createStorage = (): Storage => {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => Array.from(values.keys())[index] ?? null,
    removeItem: (key) => values.delete(key),
    setItem: (key, value) => values.set(key, String(value)),
  };
};

describe('AuthProvider and RoleGuard', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    setOnUnauthorized(undefined);
    vi.mocked(getCurrentUser).mockResolvedValue(currentUser);
    vi.stubGlobal('localStorage', createStorage());
    localStorage.removeItem('quizapp_theme_mode');
    document.documentElement.classList.remove('dark');
    document.documentElement.removeAttribute('data-theme');
    document.body.classList.remove('dark');
    window.history.pushState({}, '', '/app/teacher/results?class=1');
  });

  afterEach(() => {
    global.fetch = originalFetch;
    setOnUnauthorized(undefined);
    localStorage.removeItem('quizapp_theme_mode');
    document.documentElement.classList.remove('dark');
    document.documentElement.removeAttribute('data-theme');
    document.body.classList.remove('dark');
    if (originalMatchMedia) {
      Object.defineProperty(window, 'matchMedia', originalMatchMedia);
    } else {
      Reflect.deleteProperty(window, 'matchMedia');
    }
    vi.unstubAllGlobals();
  });

  it('applies the saved system color mode without mounting a workspace layout', async () => {
    localStorage.setItem('quizapp_theme_mode', 'system');
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });

    render(
      <AuthProvider>
        <p>Forced password change</p>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
      expect(document.documentElement).toHaveClass('dark');
    });
    expect(document.body).toHaveClass('dark');
  });

  it('redirects to login once for repeated 401s from normal app requests', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ code: 'UNAUTHORIZED', message: 'Authentication required' }),
    });

    function RequestTrigger() {
      const request = () => {
        void Promise.allSettled([
          apiClient('/api/v1/results/'),
          apiClient('/api/v1/dashboard/'),
        ]);
      };
      return <button onClick={request}>Load page data</button>;
    }

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/teacher/results?class=1']}>
          <RequestTrigger />
        </MemoryRouter>
      </AuthProvider>
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Load page data' }));

    await waitFor(() => {
      expect(redirectToLogin).toHaveBeenCalledTimes(1);
    });
    expect(redirectToLogin).toHaveBeenCalledWith('/app/teacher/results?class=1');
  });

  it('skips redirect for the initial /me bootstrap but redirects on a later /me 401', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ code: 'UNAUTHORIZED', message: 'Authentication required' }),
    });
    vi.mocked(getCurrentUser).mockImplementation((options) =>
      apiClient<CurrentUserResponse>('/api/v1/me/', options)
    );

    function RefetchButton() {
      const { refetch } = useAuth();
      return <button onClick={() => void refetch()}>Retry auth</button>;
    }

    render(
      <AuthProvider>
        <RefetchButton />
      </AuthProvider>
    );

    await waitFor(() => expect(getCurrentUser).toHaveBeenCalledTimes(1));
    expect(getCurrentUser).toHaveBeenNthCalledWith(1, { skipUnauthorizedRedirect: true });
    expect(redirectToLogin).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Retry auth' }));
    await waitFor(() => expect(redirectToLogin).toHaveBeenCalledTimes(1));
    expect(getCurrentUser).toHaveBeenNthCalledWith(2, { skipUnauthorizedRedirect: false });
    expect(redirectToLogin).toHaveBeenCalledWith('/app/teacher/results?class=1');
  });

  it('redirects guards with no user to login instead of showing the role message', async () => {
    window.history.pushState({}, '', '/app/admin/dashboard?tab=students');
    render(
      <MemoryRouter initialEntries={['/admin/dashboard']}>
        <Routes>
          <Route
            path="/admin/dashboard"
            element={
              <RoleGuard allowedRoles={['admin']}>
                <p>Admin content</p>
              </RoleGuard>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(redirectToLogin).toHaveBeenCalledWith('/app/admin/dashboard?tab=students');
    });
    expect(screen.queryByText(/current role/i)).not.toBeInTheDocument();
  });

  it('keeps the restricted message for an authenticated user with the wrong role', async () => {
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/admin/dashboard']}>
          <Routes>
            <Route
              path="/admin/dashboard"
              element={
                <RoleGuard allowedRoles={['admin']}>
                  <p>Admin content</p>
                </RoleGuard>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    expect(await screen.findByText(/current role \(student\)/i)).toBeInTheDocument();
    expect(redirectToLogin).not.toHaveBeenCalled();
  });
});
