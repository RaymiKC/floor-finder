import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import type { ProfileUpdatePayload, RegisterPayload, User } from '../types';
import {
  AUTH_REFRESHED_EVENT,
  AUTH_UNAUTHORIZED_EVENT,
  api,
  refreshSession,
  setAccessToken,
} from './api';

interface AuthContextValue {
  user: User | null;
  initializing: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  logout: () => Promise<void>;
  updateProfile: (payload: ProfileUpdatePayload) => Promise<User>;
  refreshUser: () => Promise<User | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    const handleUnauthorized = () => {
      setAccessToken(null);
      setUser(null);
    };
    const handleRefreshed = (event: Event) => {
      const detail = (event as CustomEvent<{ user?: User }>).detail;
      if (detail?.user) setUser(detail.user);
    };
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
    window.addEventListener(AUTH_REFRESHED_EVENT, handleRefreshed);
    return () => {
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
      window.removeEventListener(AUTH_REFRESHED_EVENT, handleRefreshed);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setInitializing(true);

    async function restore() {
      try {
        const session = await refreshSession();
        if (cancelled) return;
        if (!session) {
          setAccessToken(null);
          setUser(null);
          return;
        }
        let nextUser = session.user;
        try {
          nextUser = await api.getMe();
        } catch {
          // The refresh response already carries a valid user; keep it.
        }
        if (!cancelled) setUser(nextUser);
      } catch {
        if (!cancelled) {
          setAccessToken(null);
          setUser(null);
        }
      } finally {
        if (!cancelled) setInitializing(false);
      }
    }

    void restore();
    return () => {
      cancelled = true;
    };
  }, []);

  const applySession = useCallback((token: string, nextUser: User) => {
    setAccessToken(token);
    setUser(nextUser);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const response = await api.login(email, password);
      applySession(response.access_token, response.user);
      return response.user;
    },
    [applySession],
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const response = await api.register(payload);
      applySession(response.access_token, response.user);
      return response.user;
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Signing out locally must still succeed if the network or session is gone.
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const updateProfile = useCallback(async (payload: ProfileUpdatePayload) => {
    const updated = await api.updateMe(payload);
    setUser(updated);
    return updated;
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const me = await api.getMe();
      setUser(me);
      return me;
    } catch {
      return null;
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, initializing, login, register, logout, updateProfile, refreshUser }),
    [user, initializing, login, register, logout, updateProfile, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}

export function roleLabel(role: User['role']): string {
  if (role === 'retailer') return 'Retailer';
  if (role === 'admin') return 'Admin';
  return 'Customer';
}

export function homeForRole(role: User['role']): string {
  if (role === 'retailer') return '/retailer';
  if (role === 'admin') return '/admin';
  return '/';
}

export function safeNextPath(next: string | null): string | null {
  if (!next) return null;
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return null;
  if (next.startsWith('/login') || next.startsWith('/reset-password')) return null;
  return next;
}