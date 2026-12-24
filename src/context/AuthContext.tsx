import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { friendlyError, getBackend, type Backend } from '../lib/backend';
import type { AppUser } from '../lib/types';

interface AuthContextValue {
  user: AppUser | null;
  loading: boolean;
  backend: Backend | null;
  refresh: () => Promise<AppUser | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [backendReady, setBackendReady] = useState(false);
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    (async () => {
      try {
        const active = await getBackend();
        if (!mounted.current) return;
        setBackend(active);
        setBackendReady(true);
        if (!active) {
          setLoading(false);
          return;
        }
        const current = await active.getCurrentUser().catch(() => null);
        if (!mounted.current) return;
        setUser(current);
        setLoading(false);
      } catch {
        if (!mounted.current) return;
        setBackendReady(true);
        setLoading(false);
      }
    })();
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!backend) return;
    const unsubscribe = backend.onAuthChange((next) => {
      if (mounted.current) setUser(next);
    });
    return unsubscribe;
  }, [backend]);

  const refresh = useCallback(async () => {
    if (!backend) return null;
    try {
      const current = await backend.getCurrentUser();
      if (mounted.current) setUser(current);
      return current;
    } catch (error) {
      throw new Error(friendlyError(error));
    }
  }, [backend]);

  const signOut = useCallback(async () => {
    if (!backend) return;
    await backend.signOut();
    if (mounted.current) setUser(null);
  }, [backend]);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading: loading || !backendReady, backend, refresh, signOut }),
    [user, loading, backendReady, backend, refresh, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
