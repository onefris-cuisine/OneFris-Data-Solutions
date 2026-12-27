import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  GatewayStatusMap,
  OrganizationRecord,
  OrganizationType,
  PlatformAnnouncement,
  PlatformUser,
  SubscriptionPlan,
} from '../types/platform';

interface PlatformContextValue {
  token: string | null;
  user: PlatformUser | null;
  organizations: OrganizationRecord[];
  activeOrg: OrganizationRecord | null;
  setActiveOrgId: (id: string) => void;
  plans: SubscriptionPlan[];
  supportedCurrencies: string[];
  announcements: PlatformAnnouncement[];
  gateways: GatewayStatusMap | null;
  canClaimFirstAdmin: boolean;
  envAdminConfigured: boolean;
  loadingPublic: boolean;
  refreshPublic: () => Promise<void>;
  refreshSession: () => Promise<void>;
  authFetch: (path: string, init?: RequestInit) => Promise<Response>;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  register: (input: {
    name: string;
    email: string;
    password: string;
    orgName: string;
    orgType: OrganizationType;
    currency?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  claimFirstAdmin: (input: {
    name: string;
    email: string;
    password: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export const PlatformProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Session token is held strictly in React memory — never persisted to localStorage/sessionStorage
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PlatformUser | null>(null);
  const [organizations, setOrganizations] = useState<OrganizationRecord[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);

  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [supportedCurrencies, setSupportedCurrencies] = useState<string[]>(['MWK', 'USD', 'EUR', 'GBP']);
  const [announcements, setAnnouncements] = useState<PlatformAnnouncement[]>([]);
  const [gateways, setGateways] = useState<GatewayStatusMap | null>(null);
  const [canClaimFirstAdmin, setCanClaimFirstAdmin] = useState(false);
  const [envAdminConfigured, setEnvAdminConfigured] = useState(false);
  const [loadingPublic, setLoadingPublic] = useState(true);

  const refreshPublic = useCallback(async () => {
    try {
      const [statusRes, plansRes, annRes] = await Promise.all([
        fetch('/api/platform/status'),
        fetch('/api/platform/plans'),
        fetch('/api/platform/announcements'),
      ]);
      if (statusRes.ok) {
        const s = await statusRes.json();
        setCanClaimFirstAdmin(Boolean(s.canClaimFirstAdmin));
        setEnvAdminConfigured(Boolean(s.envAdminConfigured));
        setGateways(s.gateways ?? null);
        if (Array.isArray(s.supportedCurrencies)) setSupportedCurrencies(s.supportedCurrencies);
      }
      if (plansRes.ok) {
        const p = await plansRes.json();
        if (Array.isArray(p.plans)) setPlans(p.plans);
      }
      if (annRes.ok) {
        const a = await annRes.json();
        if (Array.isArray(a.announcements)) setAnnouncements(a.announcements);
      }
    } catch {
      // Backend may be offline during offline mode
    } finally {
      setLoadingPublic(false);
    }
  }, []);

  useEffect(() => {
    refreshPublic();
  }, [refreshPublic]);

  const authFetch = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (token) headers.set('Authorization', `Bearer ${token}`);
      if (activeOrgId) headers.set('X-Org-Id', activeOrgId);
      if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
      return fetch(path, { ...init, headers });
    },
    [token, activeOrgId]
  );

  const refreshSession = useCallback(async () => {
    if (!token) return;
    const res = await fetch('/api/platform/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      setToken(null);
      setUser(null);
      setOrganizations([]);
      setActiveOrgId(null);
      return;
    }
    const data = await res.json();
    setUser(data.user);
    const orgs: OrganizationRecord[] = Array.isArray(data.organizations) ? data.organizations : [];
    setOrganizations(orgs);
    setActiveOrgId((prev) => (prev && orgs.some((o) => o.id === prev) ? prev : orgs[0]?.id ?? null));
  }, [token]);

  const applyAuthPayload = (data: {
    token: string;
    user: PlatformUser;
    organizations: OrganizationRecord[];
    activeOrgId: string | null;
  }) => {
    setToken(data.token);
    setUser(data.user);
    setOrganizations(data.organizations || []);
    setActiveOrgId(data.activeOrgId || data.organizations?.[0]?.id || null);
  };

  const login = useCallback(async (email: string, password: string) => {
    try {
      const res = await fetch('/api/platform/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || 'Unable to sign in.' };
      applyAuthPayload(data);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error contacting authentication server.' };
    }
  }, []);

  const register = useCallback(
    async (input: {
      name: string;
      email: string;
      password: string;
      orgName: string;
      orgType: OrganizationType;
      currency?: string;
    }) => {
      try {
        const res = await fetch('/api/platform/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return { ok: false, error: data.error || 'Unable to register account.' };
        applyAuthPayload(data);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error contacting authentication server.' };
      }
    },
    []
  );

  const claimFirstAdmin = useCallback(
    async (input: { name: string; email: string; password: string }) => {
      try {
        const res = await fetch('/api/platform/auth/claim-admin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return { ok: false, error: data.error || 'Unable to initialize Super Admin.' };
        applyAuthPayload(data);
        setCanClaimFirstAdmin(false);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error contacting server.' };
      }
    },
    []
  );

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setOrganizations([]);
    setActiveOrgId(null);
  }, []);

  const activeOrg = organizations.find((o) => o.id === activeOrgId) ?? organizations[0] ?? null;

  return (
    <PlatformContext.Provider
      value={{
        token,
        user,
        organizations,
        activeOrg,
        setActiveOrgId,
        plans,
        supportedCurrencies,
        announcements,
        gateways,
        canClaimFirstAdmin,
        envAdminConfigured,
        loadingPublic,
        refreshPublic,
        refreshSession,
        authFetch,
        login,
        register,
        claimFirstAdmin,
        logout,
      }}
    >
      {children}
    </PlatformContext.Provider>
  );
};

export function usePlatform() {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error('usePlatform must be used within PlatformProvider');
  return ctx;
}
