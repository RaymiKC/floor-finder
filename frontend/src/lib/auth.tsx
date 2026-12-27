import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import type { RegisterPayload, User } from '../types';
import { AUTH_UNAUTHORIZED_EVENT, api, setAccessToken } from './api';

const TOKEN_KEY = 'ff_access_token';

interface AuthContextValue {
  user: User | null;
  initializing: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredToken(): string | null {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function storeToken(token: string | null): void {
  try {
    if (token) window.sessionStorage.setItem(TOKEN_KEY, token);
    else window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // Session storage is a convenience; auth state still lives in memory.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [initialToken] = useState<string | null>(() => readStoredToken());
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(Boolean(initialToken));

  const logout = useCallback(() => {
    setAccessToken(null);
    storeToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    if (!initialToken) {
      setAccessToken(null);
      setInitializing(false);
      return;
    }

    let cancelled = false;
    setAccessToken(initialToken);
    api
      .getMe()
      .then((me) => {
        if (!cancelled) setUser(me);
      })
      .catch(() => {
        if (!cancelled) logout();
      })
      .finally(() => {
        if (!cancelled) setInitializing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [initialToken, logout]);

  useEffect(() => {
    const handleUnauthorized = () => logout();
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [logout]);

  const applySession = useCallback((token: string, nextUser: User) => {
    setAccessToken(token);
    storeToken(token);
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

  const value = useMemo<AuthContextValue>(
    () => ({ user, initializing, login, register, logout }),
    [user, initializing, login, register, logout],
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
  if (!next.startsWith('/') || next.startsWith('//')) return null;
  if (next.startsWith('/login')) return null;
  return next;
}
