import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { setOnUnauthorized } from '../api/client';
import { ApiError, type CurrentUserResponse } from '../types';
import { getCurrentUser } from '../api/me';
import { getCurrentPath, redirectToLogin } from './loginRedirect';
import { initializeStoredThemeMode } from '../utils/themeMode';

interface AuthContextValue {
  data: CurrentUserResponse | null;
  loading: boolean;
  error: ApiError | null;
  refetch: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<CurrentUserResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<ApiError | null>(null);
  const redirectStarted = useRef(false);

  useEffect(() => initializeStoredThemeMode(), []);

  const fetchUser = useCallback(async (isBootstrap = false) => {
    setLoading(true);
    setError(null);
    try {
      const response = await getCurrentUser({ skipUnauthorizedRedirect: isBootstrap });
      setData(response);
      redirectStarted.current = false;
      // Sync document theme if preferred
      if (response.ui_preferences?.theme) {
        document.documentElement.setAttribute('data-app-theme', response.ui_preferences.theme);
      }
    } catch (err) {
      setError(err as ApiError);
    } finally {
      setLoading(false);
    }
  }, []);
  const refetch = useCallback(() => fetchUser(), [fetchUser]);

  useEffect(() => {
    const handleUnauthorized = () => {
      setData(null);
      setError(new ApiError(401, {
        code: 'UNAUTHORIZED',
        message: 'Your session has expired. Please sign in again.',
      }));
      if (!redirectStarted.current) {
        redirectStarted.current = true;
        redirectToLogin(getCurrentPath());
      }
    };

    setOnUnauthorized(handleUnauthorized);
    void fetchUser(true);
    return () => setOnUnauthorized(undefined);
  }, [fetchUser]);

  return (
    <AuthContext.Provider value={{ data, loading, error, refetch }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    return { data: null, loading: false, error: null, refetch: async () => {} };
  }
  return context;
}
