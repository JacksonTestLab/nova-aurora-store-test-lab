import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  auth,
  ensureFirebaseSessionPersistence,
  firebaseSignOut,
  googleAuthProvider,
} from '../lib/firebase';
import { supabase } from '../lib/supabase';
import { formatDateTimeBR } from '../utils/date';
import { sanitizeInternalRedirect } from '../utils/redirect';

export interface UserProfile {
  id: number;
  uid: string | null;
  name: string;
  email: string;
  role: 'superadmin' | 'admin' | 'caixa' | 'cliente';
  cpf: string | null;
  phone: string | null;
  birthDate: string | null;
  cep: string | null;
  address: string | null;
  number: string | null;
  complement: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  avatarUrl: string | null;
  status: string;
}

export interface LabConfig {
  appName: string;
  version: string;
  labMode: boolean;
  simulatedDelayMs: number;
  maxCashierDiscountPercent: number;
  databaseMode?: string;
  supabase?: {
    configured: boolean;
    url: string | null;
    hasServiceRole: boolean;
    hasDatabaseUrl: boolean;
  };
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface AppContextType {
  user: UserProfile | null;
  token: string | null;
  authLoading: boolean;
  config: LabConfig;
  theme: 'light' | 'dark';
  qaMode: boolean;
  hoveredTestId: string | null;
  toasts: ToastItem[];
  currentPath: string;
  sessionExpiredMessage: string | null;
  idleWarningOpen: boolean;
  idleCountdownSeconds: number;
  extendingSession: boolean;
  navigate: (path: string) => void;
  toggleTheme: () => void;
  toggleQaMode: () => void;
  addToast: (type: 'success' | 'error' | 'info', message: string) => void;
  removeToast: (id: string) => void;
  clearSessionExpiredMessage: () => void;
  saveIntendedPath: (path: string) => void;
  consumeIntendedPath: () => string | null;
  registerBeforeIdleLogout: (fn: (() => Promise<void>) | null) => void;
  extendSession: () => Promise<void>;
  apiFetch: <T = any>(url: string, options?: RequestInit) => Promise<T>;
  login: (email: string, password: string) => Promise<UserProfile>;
  loginWithGoogle: () => Promise<UserProfile>;
  loginWithSupabase: (email: string, password: string) => Promise<UserProfile>;
  register: (payload: Record<string, string>) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  refreshConfig: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const SESSION_TOKEN_KEY = 'na_token';
const SESSION_LAST_ACTIVITY_KEY = 'na_last_activity';
const SESSION_INTENDED_PATH_KEY = 'na_intended_path';

const DEFAULT_CONFIG: LabConfig = {
  appName: 'Nova Aurora Store',
  version: '1.4.0',
  labMode: true,
  simulatedDelayMs: 0,
  maxCashierDiscountPercent: 15,
};

export function getIdleTimeoutMs(): number {
  const raw = Number(import.meta.env.VITE_IDLE_TIMEOUT_MINUTES);
  if (!Number.isFinite(raw) || raw <= 0) {
    return 15 * 60 * 1000; // 15 minutos padrão
  }
  return raw * 60 * 1000;
}

export function getIdleWarningLeadMs(timeoutMs: number): number {
  // 60 segundos antes de expirar (para timeouts de QA <= 90s como 1 min, exibe 30s antes)
  return timeoutMs > 90_000 ? 60_000 : Math.max(15_000, Math.floor(timeoutMs * 0.5));
}

function getSessionToken(): string | null {
  try {
    return sessionStorage.getItem(SESSION_TOKEN_KEY);
  } catch {
    return null;
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(() => getSessionToken());
  const [authLoading, setAuthLoading] = useState(true);
  const [config, setConfig] = useState<LabConfig>(DEFAULT_CONFIG);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('na_theme');
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [qaMode, setQaMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('na_qa_mode') === 'true';
    } catch {
      return false;
    }
  });
  const [hoveredTestId, setHoveredTestId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [currentPath, setCurrentPath] = useState<string>(
    () => window.location.pathname || '/'
  );
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(null);
  const [idleWarningOpen, setIdleWarningOpen] = useState(false);
  const [idleCountdownSeconds, setIdleCountdownSeconds] = useState(60);
  const [extendingSession, setExtendingSession] = useState(false);

  const tokenRef = useRef<string | null>(token);
  const userRef = useRef<UserProfile | null>(user);
  const lastActivityAtRef = useRef<number>(Date.now());
  const lastActivityWriteRef = useRef<number>(0);
  const lastTokenRefreshAtRef = useRef<number>(Date.now());
  const refreshingTokenRef = useRef(false);
  const idleWarningOpenRef = useRef(false);
  const loggingOutRef = useRef(false);
  const beforeIdleLogoutRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    idleWarningOpenRef.current = idleWarningOpen;
  }, [idleWarningOpen]);

  // Sync theme on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('na_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Sync QA Mode on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (qaMode) root.setAttribute('data-qa-mode', 'true');
    else root.removeAttribute('data-qa-mode');
    try {
      localStorage.setItem('na_qa_mode', String(qaMode));
    } catch {
      // ignore
    }
  }, [qaMode]);

  // Track hovered data-testid when QA Mode is enabled
  useEffect(() => {
    if (!qaMode) {
      setHoveredTestId(null);
      return;
    }
    const handleMouseOver = (e: MouseEvent) => {
      const target = (e.target as HTMLElement | null)?.closest('[data-testid]');
      setHoveredTestId(target ? target.getAttribute('data-testid') : null);
    };
    document.addEventListener('mouseover', handleMouseOver);
    return () => document.removeEventListener('mouseover', handleMouseOver);
  }, [qaMode]);

  // Listen to browser history popstate
  useEffect(() => {
    const onPop = () => setCurrentPath(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((path: string) => {
    const currentFull = window.location.pathname + window.location.search;
    if (currentFull !== path) {
      window.history.pushState({}, '', path);
    }
    setCurrentPath(path.split('?')[0] || '/');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (type: 'success' | 'error' | 'info', message: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, type, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    },
    []
  );

  const clearSessionExpiredMessage = useCallback(() => {
    setSessionExpiredMessage(null);
  }, []);

  const saveIntendedPath = useCallback((path: string) => {
    const safe = sanitizeInternalRedirect(path);
    if (!safe) return;
    try {
      sessionStorage.setItem(SESSION_INTENDED_PATH_KEY, safe);
    } catch {
      // ignore
    }
  }, []);

  const consumeIntendedPath = useCallback((): string | null => {
    try {
      const raw = sessionStorage.getItem(SESSION_INTENDED_PATH_KEY);
      sessionStorage.removeItem(SESSION_INTENDED_PATH_KEY);
      return sanitizeInternalRedirect(raw);
    } catch {
      return null;
    }
  }, []);

  const registerBeforeIdleLogout = useCallback((fn: (() => Promise<void>) | null) => {
    beforeIdleLogoutRef.current = fn;
  }, []);

  const persistSessionAuth = useCallback((nextToken: string, nextUser: UserProfile) => {
    const now = Date.now();
    tokenRef.current = nextToken;
    userRef.current = nextUser;
    lastActivityAtRef.current = now;
    lastActivityWriteRef.current = now;
    lastTokenRefreshAtRef.current = now;
    setToken(nextToken);
    setUser(nextUser);
    setIdleWarningOpen(false);
    try {
      sessionStorage.setItem(SESSION_TOKEN_KEY, nextToken);
      sessionStorage.setItem(SESSION_LAST_ACTIVITY_KEY, String(now));
    } catch {
      // ignore
    }
  }, []);

  const clearClientSession = useCallback(async (clearIntended = true) => {
    tokenRef.current = null;
    userRef.current = null;
    setUser(null);
    setToken(null);
    setIdleWarningOpen(false);
    try {
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
      sessionStorage.removeItem(SESSION_LAST_ACTIVITY_KEY);
      if (clearIntended) {
        sessionStorage.removeItem(SESSION_INTENDED_PATH_KEY);
      }
    } catch {
      // ignore
    }
    if (supabase) {
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        // ignore
      }
    }
    await firebaseSignOut();
  }, []);

  const performIdleLogout = useCallback(async () => {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    const activeToken = tokenRef.current || getSessionToken();

    try {
      if (beforeIdleLogoutRef.current) {
        try {
          await beforeIdleLogoutRef.current();
        } catch {
          // ignore draft flush errors
        }
      }

      if (activeToken) {
        try {
          await fetch('/api/auth/idle-logout', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${activeToken}`,
            },
            body: JSON.stringify({
              deviceTimestamp: formatDateTimeBR(new Date()),
            }),
          });
        } catch {
          // ignore
        }
      }

      await clearClientSession(true);
      setSessionExpiredMessage('Sua sessão foi encerrada por inatividade.');
      navigate('/login');
    } finally {
      loggingOutRef.current = false;
    }
  }, [clearClientSession, navigate]);

  const apiFetch = useCallback(
    async <T = any,>(url: string, options: RequestInit = {}): Promise<T> => {
      const headers = new Headers(options.headers || {});
      if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const activeToken = tokenRef.current || getSessionToken();
      if (activeToken && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${activeToken}`);
      }

      const res = await fetch(url, {
        ...options,
        headers,
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await res.json() : null;

      if (!res.ok) {
        const isAuthEndpoint =
          url.startsWith('/api/auth/login') ||
          url.startsWith('/api/auth/register') ||
          url.startsWith('/api/auth/firebase') ||
          url.startsWith('/api/auth/supabase') ||
          url.startsWith('/api/auth/logout') ||
          url.startsWith('/api/auth/idle-logout') ||
          url.startsWith('/api/auth/me');

        if (res.status === 401 && activeToken && !isAuthEndpoint && userRef.current) {
          void performIdleLogout();
        }

        const msg = data?.error || `Erro na requisição (${res.status})`;
        const err: any = new Error(msg);
        err.status = res.status;
        err.data = data;
        throw err;
      }

      return data as T;
    },
    [performIdleLogout]
  );

  const refreshAccessToken = useCallback(async () => {
    const activeToken = tokenRef.current || getSessionToken();
    if (!activeToken || refreshingTokenRef.current) return;
    refreshingTokenRef.current = true;
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
      });
      if (res.status === 401) {
        await performIdleLogout();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data?.token) {
          tokenRef.current = data.token;
          setToken(data.token);
          lastTokenRefreshAtRef.current = Date.now();
          try {
            sessionStorage.setItem(SESSION_TOKEN_KEY, data.token);
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // ignore transient network errors
    } finally {
      refreshingTokenRef.current = false;
    }
  }, [performIdleLogout]);

  const extendSession = useCallback(async () => {
    setExtendingSession(true);
    try {
      const now = Date.now();
      lastActivityAtRef.current = now;
      lastActivityWriteRef.current = now;
      try {
        sessionStorage.setItem(SESSION_LAST_ACTIVITY_KEY, String(now));
      } catch {
        // ignore
      }
      setIdleWarningOpen(false);
      await refreshAccessToken();
    } finally {
      setExtendingSession(false);
    }
  }, [refreshAccessToken]);

  const refreshConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/config');
      if (res.ok) {
        const data = await res.json();
        setConfig(data);
      }
    } catch {
      // keep default
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const savedToken = getSessionToken();
    if (!savedToken) {
      setUser(null);
      setToken(null);
      setAuthLoading(false);
      return;
    }

    // Se a guia recarregar após já ter ultrapassado o tempo de inatividade, encerra imediatamente
    try {
      const savedLastActivity = Number(sessionStorage.getItem(SESSION_LAST_ACTIVITY_KEY) || '0');
      const timeoutMs = getIdleTimeoutMs();
      if (savedLastActivity > 0 && Date.now() - savedLastActivity >= timeoutMs) {
        await performIdleLogout();
        setAuthLoading(false);
        return;
      }
    } catch {
      // ignore
    }

    try {
      const data = await apiFetch<{ user: UserProfile }>('/api/auth/me');
      const now = Date.now();
      lastActivityAtRef.current = now;
      lastTokenRefreshAtRef.current = now;
      try {
        sessionStorage.setItem(SESSION_LAST_ACTIVITY_KEY, String(now));
      } catch {
        // ignore
      }
      setUser(data.user);
    } catch (err: any) {
      const hadToken = Boolean(savedToken);
      await clearClientSession(false);
      if (hadToken && err?.status === 401) {
        setSessionExpiredMessage('Sua sessão foi encerrada por inatividade.');
        navigate('/login');
      }
    } finally {
      setAuthLoading(false);
    }
  }, [apiFetch, clearClientSession, navigate, performIdleLogout]);

  useEffect(() => {
    refreshConfig();
    refreshUser();
  }, [refreshConfig, refreshUser]);

  // Monitor de inatividade baseado em timestamp real + visibilitychange/focus
  useEffect(() => {
    if (!user) {
      setIdleWarningOpen(false);
      return;
    }

    const timeoutMs = getIdleTimeoutMs();
    const warningLeadMs = getIdleWarningLeadMs(timeoutMs);
    const silentRefreshIntervalMs = Math.min(5 * 60 * 1000, Math.max(20_000, Math.floor(timeoutMs * 0.4)));

    const checkIdle = () => {
      if (!userRef.current || loggingOutRef.current) return;
      const now = Date.now();
      const elapsed = now - lastActivityAtRef.current;

      if (elapsed >= timeoutMs) {
        void performIdleLogout();
        return;
      }

      if (elapsed >= timeoutMs - warningLeadMs) {
        const remainingSec = Math.max(1, Math.ceil((timeoutMs - elapsed) / 1000));
        setIdleWarningOpen(true);
        setIdleCountdownSeconds(remainingSec);
      } else if (idleWarningOpenRef.current) {
        setIdleWarningOpen(false);
      }
    };

    const recordActivity = () => {
      if (!userRef.current || idleWarningOpenRef.current || loggingOutRef.current) return;
      const now = Date.now();
      if (now - lastActivityWriteRef.current < 500) return;

      lastActivityAtRef.current = now;
      lastActivityWriteRef.current = now;
      try {
        sessionStorage.setItem(SESSION_LAST_ACTIVITY_KEY, String(now));
      } catch {
        // ignore
      }

      if (now - lastTokenRefreshAtRef.current >= silentRefreshIntervalMs) {
        void refreshAccessToken();
      }
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        checkIdle();
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
    ];
    events.forEach((evt) => window.addEventListener(evt, recordActivity, { passive: true }));
    document.addEventListener('scroll', recordActivity, { passive: true, capture: true });
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', checkIdle);

    const intervalId = window.setInterval(checkIdle, 1000);
    checkIdle();

    return () => {
      window.clearInterval(intervalId);
      events.forEach((evt) => window.removeEventListener(evt, recordActivity));
      document.removeEventListener('scroll', recordActivity, true);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', checkIdle);
    };
  }, [user, performIdleLogout, refreshAccessToken]);

  const login = async (email: string, password: string): Promise<UserProfile> => {
    const data = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setSessionExpiredMessage(null);
    persistSessionAuth(data.token, data.user);
    return data.user;
  };

  const loginWithGoogle = async (): Promise<UserProfile> => {
    try {
      await ensureFirebaseSessionPersistence();
      const result = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await result.user.getIdToken();
      const data = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/firebase', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      setSessionExpiredMessage(null);
      persistSessionAuth(data.token, data.user);
      return data.user;
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/unauthorized-domain') {
        const host = window.location.hostname;
        throw new Error(
          `Domínio "${host}" não autorizado no Firebase Authentication. Adicione "${host}" em Firebase Console → Authentication → Settings → Authorized domains (projeto ${auth.app.options.projectId || 'elated-bond-zlvvl'}).`
        );
      }
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        throw new Error('Autenticação com Google cancelada pelo usuário.');
      }
      if (code === 'auth/popup-blocked') {
        throw new Error(
          'O navegador bloqueou o pop-up do Google. Permita pop-ups para este site e tente novamente.'
        );
      }
      if (code === 'auth/operation-not-allowed') {
        throw new Error('O provedor Google não está ativado no Firebase Authentication.');
      }
      throw err;
    }
  };

  const loginWithSupabase = async (email: string, password: string): Promise<UserProfile> => {
    if (!supabase) {
      throw new Error('Cliente Supabase não configurado no ambiente.');
    }
    const { data: sbData, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error || !sbData.session?.access_token) {
      throw new Error(error?.message || 'Falha ao autenticar via Supabase.');
    }
    const data = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/supabase', {
      method: 'POST',
      body: JSON.stringify({ accessToken: sbData.session.access_token }),
    });
    setSessionExpiredMessage(null);
    persistSessionAuth(data.token, data.user);
    return data.user;
  };

  const register = async (payload: Record<string, string>): Promise<UserProfile> => {
    const data = await apiFetch<{ user: UserProfile; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setSessionExpiredMessage(null);
    persistSessionAuth(data.token, data.user);
    return data.user;
  };

  const logout = async () => {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    try {
      const activeToken = tokenRef.current || getSessionToken();
      if (activeToken) {
        try {
          await fetch('/api/auth/logout', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${activeToken}`,
            },
          });
        } catch {
          // ignore
        }
      }
      setSessionExpiredMessage(null);
      await clearClientSession(true);
      navigate('/login');
    } finally {
      loggingOutRef.current = false;
    }
  };

  const toggleTheme = () => setTheme((t) => (t === 'light' ? 'dark' : 'light'));
  const toggleQaMode = () => setQaMode((q) => !q);

  return (
    <AppContext.Provider
      value={{
        user,
        token,
        authLoading,
        config,
        theme,
        qaMode,
        hoveredTestId,
        toasts,
        currentPath,
        sessionExpiredMessage,
        idleWarningOpen,
        idleCountdownSeconds,
        extendingSession,
        navigate,
        toggleTheme,
        toggleQaMode,
        addToast,
        removeToast,
        clearSessionExpiredMessage,
        saveIntendedPath,
        consumeIntendedPath,
        registerBeforeIdleLogout,
        extendSession,
        apiFetch,
        login,
        loginWithGoogle,
        loginWithSupabase,
        register,
        logout,
        refreshUser,
        refreshConfig,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser usado dentro de AppProvider');
  return ctx;
}
