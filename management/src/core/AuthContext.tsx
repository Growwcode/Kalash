import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiClientError, createBrowserTokenStorage, KalasApiClient } from './api';
import type { AuthTokensDto, BranchDto, UserProfileDto } from './contracts';
import type { TokenStorageKind } from './env';

export type NodeTargetMode = 'CLOUD' | 'EDGE' | 'OFFLINE_SIM';

interface AuthContextValue {
  api: KalasApiClient;
  user: UserProfileDto | null;
  loading: boolean;
  branches: BranchDto[];
  activeBranchId: string;
  setActiveBranchId: (branchId: string) => void;
  nodeMode: NodeTargetMode;
  setNodeMode: (mode: NodeTargetMode) => void;
  accessToken: string | null;
  login: (
    email: string,
    password: string,
    preferredRole?: string,
    requiredRoles?: readonly string[]
  ) => Promise<UserProfileDto>;
  loginWithOtp: (
    email: string,
    otp: string,
    preferredRole?: string,
    requiredRoles?: readonly string[]
  ) => Promise<UserProfileDto>;
  registerCustomer: (input: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    tenantId?: string;
    marketingOptIn: boolean;
  }) => Promise<UserProfileDto>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  appId: string;
  allowedRoles?: string[];
  defaultNodeMode?: NodeTargetMode;
  cloudUrl?: string;
  edgeUrl?: string;
  tokenStorageKind?: TokenStorageKind;
  idleTimeoutMinutes?: number;
  panelSalt?: string;
  children: React.ReactNode;
}

export function AuthProvider({
  appId,
  allowedRoles,
  defaultNodeMode = 'CLOUD',
  cloudUrl = '',
  edgeUrl = 'http://localhost:8081',
  tokenStorageKind = 'sessionStorage',
  idleTimeoutMinutes = 30,
  panelSalt = appId,
  children,
}: AuthProviderProps) {
  const storagePrefix = `kalas:${appId}:${panelSalt.slice(0, 8)}`;
  const tokenStorage = useMemo(
    () => createBrowserTokenStorage(storagePrefix, tokenStorageKind),
    [storagePrefix, tokenStorageKind]
  );
  const [nodeMode, setNodeModeState] = useState<NodeTargetMode>(defaultNodeMode);
  const [user, setUser] = useState<UserProfileDto | null>(null);
  const [branches, setBranches] = useState<BranchDto[]>([]);
  const [activeBranchId, setActiveBranchIdState] = useState<string>(
    () => localStorage.getItem(`${storagePrefix}:branch`) ?? ''
  );
  const [loading, setLoading] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(() => tokenStorage.getAccessToken());

  const api = useMemo(() => {
    const base = nodeMode === 'EDGE' ? edgeUrl : nodeMode === 'OFFLINE_SIM' ? 'http://127.0.0.1:59999' : cloudUrl;
    return new KalasApiClient({
      baseUrl: base,
      panelId: appId,
      tokenStorage,
      onUnauthorized: () => {
        setUser(null);
        setAccessToken(null);
      },
    });
  }, [appId, cloudUrl, edgeUrl, nodeMode, tokenStorage]);

  const setNodeMode = useCallback((mode: NodeTargetMode) => {
    setNodeModeState(mode);
    const nextUrl = mode === 'EDGE' ? edgeUrl : mode === 'OFFLINE_SIM' ? 'http://127.0.0.1:59999' : cloudUrl;
    api.setBaseUrl(nextUrl);
  }, [api, cloudUrl, edgeUrl]);

  const setActiveBranchId = useCallback((branchId: string) => {
    setActiveBranchIdState(branchId);
    localStorage.setItem(`${storagePrefix}:branch`, branchId);
  }, [storagePrefix]);

  const applyBranches = useCallback((profile: UserProfileDto, list: BranchDto[]) => {
    setBranches(list);
    if (list.length > 0) {
      const stored = localStorage.getItem(`${storagePrefix}:branch`);
      const valid = list.find((b) => b.id === stored) ?? list.find((b) => b.id === profile.activeBranchId) ?? list[0];
      setActiveBranchIdState(valid.id);
      localStorage.setItem(`${storagePrefix}:branch`, valid.id);
    }
  }, [storagePrefix]);

  const loadBranches = useCallback(async (profile: UserProfileDto) => {
    if (profile.platformUser || profile.activeRole === 'CUSTOMER') {
      setBranches([]);
      return;
    }
    try {
      const list = await api.get<BranchDto[]>('/api/v1/branches');
      applyBranches(profile, list);
    } catch {
      // ignore if user role doesn't use branches
    }
  }, [api, applyBranches]);

  const refreshProfile = useCallback(async () => {
    const token = tokenStorage.getAccessToken();
    setAccessToken(token);
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const [profileRes, branchesRes] = await Promise.allSettled([
        api.get<UserProfileDto>('/api/v1/auth/me'),
        api.get<BranchDto[]>('/api/v1/branches'),
      ]);
      if (profileRes.status !== 'fulfilled') {
        throw profileRes.reason;
      }
      const profile = profileRes.value;
      if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(profile.activeRole)) {
        tokenStorage.clear();
        setUser(null);
        setAccessToken(null);
      } else {
        setUser(profile);
        if (profile.platformUser || profile.activeRole === 'CUSTOMER') {
          setBranches([]);
        } else if (branchesRes.status === 'fulfilled') {
          applyBranches(profile, branchesRes.value);
        } else {
          await loadBranches(profile);
        }
      }
    } catch {
      tokenStorage.clear();
      setUser(null);
      setAccessToken(null);
    } finally {
      setLoading(false);
    }
  }, [allowedRoles, api, applyBranches, loadBranches, tokenStorage]);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const login = useCallback(async (
    email: string,
    password: string,
    preferredRole?: string,
    requiredRoles?: readonly string[]
  ): Promise<UserProfileDto> => {
    const tokens = await api.post<AuthTokensDto>('/api/v1/auth/login', {
      email,
      password,
      deviceId: `${appId}-web`,
      preferredRole,
    });
    const effectiveAllowed = requiredRoles && requiredRoles.length > 0 ? requiredRoles : allowedRoles;
    if (effectiveAllowed && effectiveAllowed.length > 0 && !effectiveAllowed.includes(tokens.user.activeRole)) {
      throw new ApiClientError(
        `Account role ${tokens.user.activeRole.replace(/_/g, ' ')} is not authorized for the selected panel.`,
        { status: 403, code: 'PANEL_ROLE_MISMATCH' }
      );
    }
    tokenStorage.setTokens(tokens.accessToken, tokens.refreshToken);
    setAccessToken(tokens.accessToken);
    setUser(tokens.user);
    await loadBranches(tokens.user);
    return tokens.user;
  }, [allowedRoles, api, appId, loadBranches, tokenStorage]);

  const loginWithOtp = useCallback(async (
    email: string,
    otp: string,
    preferredRole?: string,
    requiredRoles?: readonly string[]
  ): Promise<UserProfileDto> => {
    const tokens = await api.post<AuthTokensDto>('/api/v1/auth/otp/login', {
      email,
      otp,
      deviceId: `${appId}-web`,
      preferredRole,
    });
    const effectiveAllowed = requiredRoles && requiredRoles.length > 0 ? requiredRoles : allowedRoles;
    if (effectiveAllowed && effectiveAllowed.length > 0 && !effectiveAllowed.includes(tokens.user.activeRole)) {
      throw new ApiClientError(
        `Account role ${tokens.user.activeRole.replace(/_/g, ' ')} is not authorized for the selected panel.`,
        { status: 403, code: 'PANEL_ROLE_MISMATCH' }
      );
    }
    tokenStorage.setTokens(tokens.accessToken, tokens.refreshToken);
    setAccessToken(tokens.accessToken);
    setUser(tokens.user);
    await loadBranches(tokens.user);
    return tokens.user;
  }, [allowedRoles, api, appId, loadBranches, tokenStorage]);

  const registerCustomer = useCallback(async (input: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    tenantId?: string;
    marketingOptIn: boolean;
  }): Promise<UserProfileDto> => {
    const tokens = await api.post<AuthTokensDto>('/api/v1/auth/customer-register', input);
    tokenStorage.setTokens(tokens.accessToken, tokens.refreshToken);
    setAccessToken(tokens.accessToken);
    setUser(tokens.user);
    return tokens.user;
  }, [api, tokenStorage]);

  const logout = useCallback(async () => {
    try {
      const refreshToken = tokenStorage.getRefreshToken();
      await api.post('/api/v1/auth/logout', { refreshToken });
    } catch {
      // ignore network failures on logout
    }
    tokenStorage.clear();
    setAccessToken(null);
    setUser(null);
    setBranches([]);
  }, [api, tokenStorage]);

  useEffect(() => {
    if (!user || idleTimeoutMinutes <= 0) return;
    let timerId: number;
    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        void logout();
      }, idleTimeoutMinutes * 60 * 1000);
    };
    const events: (keyof WindowEventMap)[] = ['mousemove', 'keydown', 'click', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();
    return () => {
      window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [idleTimeoutMinutes, logout, user]);

  return (
    <AuthContext.Provider
      value={{
        api,
        user,
        loading,
        branches,
        activeBranchId,
        setActiveBranchId,
        nodeMode,
        setNodeMode,
        accessToken,
        login,
        loginWithOtp,
        registerCustomer,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
