import crypto from 'crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  ROLE_PERMISSIONS,
  appendPlatformAudit,
  createBackupSnapshot,
  getAiUsageStats,
  getDb,
  getEnvSuperAdminConfig,
  hasOrgPermission,
  hashPassword,
  issueSessionToken,
  listBackupSnapshots,
  restoreBackupSnapshot,
  sanitizeUser,
  saveDb,
  userHasSuperAdminAccess,
  verifyPassword,
  verifySessionToken,
  type OrganizationRecord,
  type OrganizationType,
  type PlatformRole,
  type StoredUser,
} from './platformStore.ts';

interface RateBucket {
  count: number;
  resetAt: number;
}
const rateBuckets = new Map<string, RateBucket>();

function checkRateLimit(key: string, maxPerMinute: number): { allowed: boolean } {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return { allowed: true };
  }
  bucket.count += 1;
  return { allowed: bucket.count <= maxPerMinute };
}

function getBearerToken(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return undefined;
}

function resolveAuthenticatedUser(req: Request): StoredUser | null {
  const payload = verifySessionToken(getBearerToken(req));
  if (!payload) return null;
  const db = getDb();
  const user = db.users.find((u) => u.id === payload.sub);
  if (!user || user.status !== 'active') return null;
  return user;
}

function safeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isRealEnvConfigured(name: string): boolean {
  const raw = process.env[name]?.trim() || '';
  const unquoted = raw.replace(/^["']|["']$/g, '').trim();
  return Boolean(unquoted && !unquoted.startsWith('MY_'));
}

function getPaymentGatewayStatus() {
  const paychangu = isRealEnvConfigured('PAYCHANGU_SECRET_KEY');
  const stripe = isRealEnvConfigured('STRIPE_SECRET_KEY');
  const smtp =
    isRealEnvConfigured('SMTP_HOST') &&
    isRealEnvConfigured('SMTP_USER') &&
    isRealEnvConfigured('SMTP_PASS');
  return {
    paychangu: { label: 'PayChangu (Malawi / MWK)', configured: paychangu },
    stripe: { label: 'Stripe (International Cards)', configured: stripe },
    smtp: { label: 'Transactional Email (SMTP)', configured: smtp },
  };
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'workspace'
  );
}

function getUserOrganizations(user: StoredUser): OrganizationRecord[] {
  const db = getDb();
  if (userHasSuperAdminAccess(user)) return db.organizations;
  return db.organizations.filter((o) => o.members.some((m) => m.userId === user.id));
}

function requireAuth(req: Request, res: Response): StoredUser | null {
  const user = resolveAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return null;
  }
  return user;
}

function requireSuperAdmin(req: Request, res: Response): StoredUser | null {
  const user = requireAuth(req, res);
  if (!user) return null;
  if (!userHasSuperAdminAccess(user)) {
    appendPlatformAudit({
      actorId: user.id,
      actorEmail: user.email,
      orgId: null,
      action: 'Unauthorized super-admin access attempt',
      severity: 'security',
      details: `Blocked non-super-admin caller on ${req.path}.`,
    });
    saveDb();
    res.status(403).json({ error: 'Super Administrator privileges are required.' });
    return null;
  }
  return user;
}

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  next();
}

export function aiMeteringMiddleware(req: Request, res: Response, next: NextFunction): void {
  // Never meter GET polling or /status health checks
  if (req.method === 'GET' || req.path === '/status' || req.path.endsWith('/status')) {
    next();
    return;
  }
  const user = resolveAuthenticatedUser(req);
  const requestedOrgId =
    typeof req.headers['x-org-id'] === 'string' ? req.headers['x-org-id'].trim() : '';
  const db = getDb();
  const org =
    user && requestedOrgId
      ? db.organizations.find(
          (o) =>
            o.id === requestedOrgId &&
            (userHasSuperAdminAccess(user) || o.members.some((m) => m.userId === user.id))
        ) || null
      : null;

  if (org) {
    const plan = db.plans.find((p) => p.id === org.planId);
    const maxReq = plan?.limits.maxAiRequestsPerMonth ?? 25;
    const monthKey = new Date().toISOString().slice(0, 7);
    const used = db.aiUsage.filter((e) => e.orgId === org.id && e.monthKey === monthKey).length;
    if (used >= maxReq) {
      res.status(429).json({
        error: `Monthly AI quota reached (${used}/${maxReq}) for ${org.name}. Upgrade plan or wait for next billing month.`,
        code: 'AI_QUOTA_EXCEEDED',
      });
      return;
    }
  }

  const startBytes = JSON.stringify(req.body ?? {}).length;
  res.on('finish', () => {
    try {
      const monthKey = new Date().toISOString().slice(0, 7);
      const estimatedTokens = Math.max(120, Math.round(startBytes / 4) + 250);
      db.aiUsage.unshift({
        id: `ai_${crypto.randomBytes(5).toString('hex')}`,
        orgId: org?.id ?? null,
        userId: user?.id ?? null,
        endpoint: req.path,
        model: 'gemini-helium',
        estimatedTokens,
        statusCode: res.statusCode,
        monthKey,
        timestamp: new Date().toISOString(),
      });
      if (db.aiUsage.length > 2000) db.aiUsage.length = 2000;
      saveDb();
    } catch {
      // Non-fatal metering error
    }
  });

  next();
}

export function registerPlatformRoutes(app: Express): void {
  app.use(securityHeadersMiddleware);

  // =========================================================================
  // 1. Public Status, Plans, Announcements & Contact Enquiries
  // =========================================================================

  app.get('/api/platform/status', (_req, res) => {
    const db = getDb();
    const envAdmin = getEnvSuperAdminConfig();
    const canClaimFirstAdmin = !envAdmin.configured && !db.superAdminClaimed;
    res.json({
      ok: true,
      maintenanceMode: db.settings.maintenanceMode,
      supportedCurrencies: db.settings.supportedCurrencies,
      defaultCurrency: db.settings.defaultCurrency,
      canClaimFirstAdmin,
      envAdminConfigured: envAdmin.configured,
      gateways: getPaymentGatewayStatus(),
      totalOrganizations: db.organizations.length,
    });
  });

  app.get('/api/platform/plans', (_req, res) => {
    const db = getDb();
    res.json({
      plans: db.plans.filter((p) => p.active),
      supportedCurrencies: db.settings.supportedCurrencies,
      defaultCurrency: db.settings.defaultCurrency,
      gateways: getPaymentGatewayStatus(),
    });
  });

  app.get('/api/platform/announcements', (_req, res) => {
    const db = getDb();
    res.json({ announcements: db.announcements.filter((a) => a.active).slice(0, 10) });
  });

  app.post('/api/platform/contact', (req, res) => {
    const rl = checkRateLimit(`contact_${req.ip || 'local'}`, 10);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many enquiries submitted. Please wait a minute.' });
      return;
    }
    const body = req.body as {
      name?: string;
      email?: string;
      organization?: string;
      topic?: string;
      message?: string;
    };
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
    const email = safeEmail(body.email);
    const organization =
      typeof body.organization === 'string' ? body.organization.trim().slice(0, 160) : '';
    const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 60) : 'general';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 3000) : '';
    if (!name || !isValidEmail(email) || message.length < 10) {
      res.status(400).json({ error: 'Provide your name, a valid email, and a message (min 10 characters).' });
      return;
    }
    const db = getDb();
    const enquiry = {
      id: `enq_${crypto.randomBytes(5).toString('hex')}`,
      name,
      email,
      organization,
      topic,
      message,
      status: 'new' as const,
      createdAt: new Date().toISOString(),
    };
    db.enquiries.unshift(enquiry);
    appendPlatformAudit({
      actorId: null,
      actorEmail: email,
      orgId: null,
      action: 'Public contact enquiry received',
      severity: 'info',
      details: `Topic: ${topic} (${organization || 'Individual'})`,
    });
    saveDb();
    res.status(201).json({ enquiry });
  });

  // =========================================================================
  // 2. Authentication & First-Run Super Admin Setup
  // =========================================================================

  app.post('/api/platform/auth/claim-admin', (req, res) => {
    const db = getDb();
    const envAdmin = getEnvSuperAdminConfig();
    if (envAdmin.configured) {
      res.status(403).json({
        error: 'Super Admin credentials are managed by environment secrets (SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD).',
      });
      return;
    }
    if (db.superAdminClaimed) {
      res.status(409).json({ error: 'Platform Super Administrator has already been initialized.' });
      return;
    }
    const body = req.body as { name?: string; email?: string; password?: string };
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = safeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!name || !isValidEmail(email) || password.length < 10) {
      res.status(400).json({ error: 'Provide name, valid email, and a strong password (minimum 10 characters).' });
      return;
    }
    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    let user = db.users.find((u) => u.email === email);
    if (user) {
      user.fullName = name;
      user.passwordHash = hash;
      user.passwordSalt = salt;
      user.isPlatformAdmin = true;
      user.status = 'active';
      user.lastLoginAt = now;
    } else {
      user = {
        id: `usr_${crypto.randomBytes(5).toString('hex')}`,
        email,
        fullName: name,
        passwordHash: hash,
        passwordSalt: salt,
        isPlatformAdmin: true,
        status: 'active',
        createdAt: now,
        lastLoginAt: now,
      };
      db.users.push(user);
    }
    db.superAdminClaimed = true;
    appendPlatformAudit({
      actorId: user.id,
      actorEmail: user.email,
      orgId: null,
      action: 'First-run Super Admin claimed',
      severity: 'security',
      details: 'Initialized platform super-administrator account.',
    });
    saveDb();
    const token = issueSessionToken(user);
    res.status(201).json({
      token,
      user: sanitizeUser(user),
      organizations: getUserOrganizations(user),
      activeOrgId: getUserOrganizations(user)[0]?.id ?? null,
    });
  });

  app.post('/api/platform/auth/register', (req, res) => {
    const rl = checkRateLimit(`register_${req.ip || 'local'}`, 12);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many registration attempts. Retry shortly.' });
      return;
    }
    const body = req.body as {
      name?: string;
      email?: string;
      password?: string;
      orgName?: string;
      orgType?: OrganizationType;
      currency?: string;
    };
    const email = safeEmail(body.email);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!name || !isValidEmail(email) || password.length < 8) {
      res.status(400).json({ error: 'Provide full name, valid email, and password (minimum 8 characters).' });
      return;
    }
    const db = getDb();
    if (db.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email is already registered.' });
      return;
    }
    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    const user: StoredUser = {
      id: `usr_${crypto.randomBytes(5).toString('hex')}`,
      email,
      fullName: name,
      passwordHash: hash,
      passwordSalt: salt,
      isPlatformAdmin: false,
      status: 'active',
      createdAt: now,
      lastLoginAt: now,
    };
    db.users.push(user);

    const orgName =
      typeof body.orgName === 'string' && body.orgName.trim()
        ? body.orgName.trim().slice(0, 100)
        : `${name}'s Workspace`;
    const orgType: OrganizationType = body.orgType || 'individual';
    const currency = db.settings.supportedCurrencies.includes(body.currency || '')
      ? (body.currency as string)
      : db.settings.defaultCurrency;

    const org: OrganizationRecord = {
      id: `org_${crypto.randomBytes(5).toString('hex')}`,
      name: orgName,
      slug: `${slugify(orgName)}-${crypto.randomBytes(2).toString('hex')}`,
      type: orgType,
      description: '',
      country: 'Malawi',
      billingCurrency: currency,
      retentionDays: 365,
      ssoReady: false,
      planId: 'free',
      subscriptionStatus: 'active',
      trialEndsAt: null,
      status: 'active',
      members: [
        {
          userId: user.id,
          email: user.email,
          fullName: user.fullName,
          role: 'org_admin',
          teamIds: [],
          joinedAt: now,
        },
      ],
      teams: [],
      resources: [],
      createdAt: now,
      updatedAt: now,
    };
    db.organizations.push(org);
    appendPlatformAudit({
      actorId: user.id,
      actorEmail: user.email,
      orgId: org.id,
      action: 'Account and workspace registered',
      severity: 'info',
      details: `Created ${org.name} (${org.type})`,
    });
    saveDb();

    const token = issueSessionToken(user);
    res.status(201).json({
      token,
      user: sanitizeUser(user),
      organizations: [org],
      activeOrgId: org.id,
    });
  });

  app.post('/api/platform/auth/login', (req, res) => {
    const rl = checkRateLimit(`login_${req.ip || 'local'}`, 20);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many sign-in attempts. Please wait a minute.' });
      return;
    }
    const body = req.body as { email?: string; password?: string };
    const email = safeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !password) {
      res.status(400).json({ error: 'Enter both email and password.' });
      return;
    }

    const db = getDb();
    const envAdmin = getEnvSuperAdminConfig();

    // Environment-configured Super Admin always overrides fallback claim hash
    if (envAdmin.configured && email === envAdmin.email) {
      const a = Buffer.from(password, 'utf8');
      const b = Buffer.from(envAdmin.password, 'utf8');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        const now = new Date().toISOString();
        let user = db.users.find((u) => u.email === email);
        if (!user) {
          const { hash, salt } = hashPassword(password);
          user = {
            id: `usr_${crypto.randomBytes(5).toString('hex')}`,
            email,
            fullName: 'Platform Super Admin',
            passwordHash: hash,
            passwordSalt: salt,
            isPlatformAdmin: true,
            status: 'active',
            createdAt: now,
            lastLoginAt: now,
          };
          db.users.push(user);
        } else {
          user.isPlatformAdmin = true;
          user.lastLoginAt = now;
        }
        saveDb();
        const token = issueSessionToken(user);
        const orgs = getUserOrganizations(user);
        res.json({
          token,
          user: sanitizeUser(user),
          organizations: orgs,
          activeOrgId: orgs[0]?.id ?? null,
        });
        return;
      }
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const user = db.users.find((u) => u.email === email);
    if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'This account is suspended. Contact platform support.' });
      return;
    }
    user.lastLoginAt = new Date().toISOString();
    saveDb();
    const token = issueSessionToken(user);
    const orgs = getUserOrganizations(user);
    res.json({
      token,
      user: sanitizeUser(user),
      organizations: orgs,
      activeOrgId: orgs[0]?.id ?? null,
    });
  });

  app.get('/api/platform/auth/me', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const orgs = getUserOrganizations(user);
    res.json({
      user: sanitizeUser(user),
      organizations: orgs,
      activeOrgId: orgs[0]?.id ?? null,
      permissionsByRole: ROLE_PERMISSIONS,
    });
  });

  app.post('/api/platform/auth/password', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const body = req.body as { currentPassword?: string; newPassword?: string };
    if (typeof body.currentPassword !== 'string' || typeof body.newPassword !== 'string') {
      res.status(400).json({ error: 'Provide current and new password.' });
      return;
    }
    if (!verifyPassword(body.currentPassword, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (body.newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    const { hash, salt } = hashPassword(body.newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    appendPlatformAudit({
      actorId: user.id,
      actorEmail: user.email,
      orgId: null,
      action: 'Password changed',
      severity: 'security',
      details: 'Account credentials rotated by user.',
    });
    saveDb();
    res.json({ ok: true, message: 'Password updated successfully.' });
  });

  // =========================================================================
  // 3. Multi-Tenant Organizations, Members, Teams & Resource Registry
  // =========================================================================

  app.get('/api/platform/orgs', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    res.json({ organizations: getUserOrganizations(user) });
  });

  app.post('/api/platform/orgs', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const body = req.body as {
      name?: string;
      type?: OrganizationType;
      description?: string;
      country?: string;
      currency?: string;
    };
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    if (!name) {
      res.status(400).json({ error: 'Organization name is required.' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    const currency = db.settings.supportedCurrencies.includes(body.currency || '')
      ? (body.currency as string)
      : db.settings.defaultCurrency;
    const org: OrganizationRecord = {
      id: `org_${crypto.randomBytes(5).toString('hex')}`,
      name,
      slug: `${slugify(name)}-${crypto.randomBytes(2).toString('hex')}`,
      type: body.type || 'organization',
      description: typeof body.description === 'string' ? body.description.trim().slice(0, 500) : '',
      country: typeof body.country === 'string' ? body.country.trim().slice(0, 80) : 'Malawi',
      billingCurrency: currency,
      retentionDays: 365,
      ssoReady: false,
      planId: 'free',
      subscriptionStatus: 'active',
      trialEndsAt: null,
      status: 'active',
      members: [
        {
          userId: user.id,
          email: user.email,
          fullName: user.fullName,
          role: 'org_admin',
          teamIds: [],
          joinedAt: now,
        },
      ],
      teams: [],
      resources: [],
      createdAt: now,
      updatedAt: now,
    };
    db.organizations.push(org);
    appendPlatformAudit({
      actorId: user.id,
      actorEmail: user.email,
      orgId: org.id,
      action: 'Organization created',
      severity: 'info',
      details: `${org.name} (${org.type})`,
    });
    saveDb();
    res.status(201).json({ organization: org });
  });

  function resolveAuthorizedOrg(
    req: Request,
    res: Response,
    user: StoredUser,
    requiredAction?: Parameters<typeof hasOrgPermission>[2]
  ): OrganizationRecord | null {
    const db = getDb();
    const org = db.organizations.find((o) => o.id === req.params.orgId);
    if (!org) {
      res.status(404).json({ error: 'Organization not found.' });
      return null;
    }
    const isMember = org.members.some((m) => m.userId === user.id);
    if (!isMember && !userHasSuperAdminAccess(user)) {
      appendPlatformAudit({
        actorId: user.id,
        actorEmail: user.email,
        orgId: org.id,
        action: 'Cross-tenant access blocked',
        severity: 'security',
        details: `Denied access to ${org.name} (${req.method} ${req.path}).`,
      });
      saveDb();
      res.status(403).json({ error: 'Access denied to this organization workspace.' });
      return null;
    }
    if (requiredAction && !hasOrgPermission(user, org, requiredAction)) {
      res.status(403).json({ error: `Your role does not permit "${requiredAction}".` });
      return null;
    }
    return org;
  }

  app.get('/api/platform/orgs/:orgId', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const org = resolveAuthorizedOrg(req, res, user);
    if (!org) return;
    const db = getDb();
    const plan = db.plans.find((p) => p.id === org.planId) || db.plans[0];
    const invoices = db.invoices.filter((i) => i.orgId === org.id);
    res.json({ organization: org, plan, invoices, aiUsage: getAiUsageStats(org.id) });
  });

  app.patch('/api/platform/orgs/:orgId', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const org = resolveAuthorizedOrg(req, res, user, 'org:manage');
    if (!org) return;
    const body = req.body as Partial<OrganizationRecord>;
    if (typeof body.name === 'string' && body.name.trim()) org.name = body.name.trim().slice(0, 100);
    if (typeof body.description === 'string') org.description = body.description.trim().slice(0, 500);
    if (typeof body.country === 'string') org.country = body.country.trim().slice(0, 80);
    if (typeof body.retentionDays === 'number' && Number.isFinite(body.retentionDays)) {
      org.retentionDays = Math.max(30, Math.min(3650, Math.round(body.retentionDays)));
    }
    if (typeof body.ssoReady === 'boolean') org.ssoReady = body.ssoReady;
    if (body.type) org.type = body.type;
    org.updatedAt = new Date().toISOString();
    saveDb();
    res.json({ organization: org });
  });

  app.post('/api/platform/orgs/:orgId/members', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const org = resolveAuthorizedOrg(req, res, user, 'members:manage');
    if (!org) return;
    const db = getDb();
    const plan = db.plans.find((p) => p.id === org.planId);
    if (plan && org.members.length >= plan.limits.maxUsers) {
      res.status(403).json({
        error: `Seat limit reached (${org.members.length}/${plan.limits.maxUsers}) on the ${plan.name} plan.`,
      });
      return;
    }
    const body = req.body as { email?: string; fullName?: string; role?: PlatformRole; teamIds?: string[] };
    const email = safeEmail(body.email);
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Provide a valid member email address.' });
      return;
    }
    if (org.members.some((m) => m.email === email)) {
      res.status(409).json({ error: 'User is already a member of this organization.' });
      return;
    }
    const role: PlatformRole =
      body.role && body.role in ROLE_PERMISSIONS && body.role !== 'super_admin'
        ? body.role
        : 'data_analyst';
    const existingUser = db.users.find((u) => u.email === email);
    const member = {
      userId: existingUser?.id || `inv_${crypto.randomBytes(4).toString('hex')}`,
      email,
      fullName: existingUser?.fullName || (typeof body.fullName === 'string' && body.fullName.trim()) || email.split('@')[0],
      role,
      teamIds: Array.isArray(body.teamIds) ? body.teamIds.filter((t) => typeof t === 'string') : [],
      joinedAt: new Date().toISOString(),
    };
    org.members.push(member);
    org.updatedAt = new Date().toISOString();
    appendPlatformAudit({
      actorId: user.id,
      actorEmail: user.email,
      orgId: org.id,
      action: 'Member added',
      severity: 'info',
      details: `${email} assigned role ${role}`,
    });
    saveDb();
    res.status(201).json({ member, organization: org });
  });

  app.patch('/api/platform/orgs/:orgId/members/:memberId', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const org = resolveAuthorizedOrg(req, res, user, 'members:manage');
    if (!org) return;
    const member = org.members.find((m) => m.userId === req.params.memberId);
    if (!member) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    const body = req.body as { role?: PlatformRole; teamIds?: string[] };
    if (body.role && body.role in ROLE_PERMISSIONS && body.role !== 'super_admin') {
      member.role = body.role;
    }
    if (Array.isArray(body.teamIds)) {
      member.teamIds = body.teamIds.filter((t) => typeof t === 'string');
    }
    org.updatedAt = new Date().toISOString();
    saveDb();
    res.json({ member, organization: org });
  });

  app.delete('/api/platform/orgs/:orgId/members/:memberId', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const org = resolveAuthorizedOrg(req, res, user, 'members:manage');
    if (!org) return;
    if (req.params.memberId === user.id && org.members.filter((m) => m.role === 'org_admin').length <= 1) {
      res.status(400).json({ error: 'Cannot remove the sole organization administrator.' });
      return;
    }
    org.members = org.members.filter((m) => m.userId !== req.params.memberId);
    org.updatedAt = new Date().toISOString();
    saveDb();
    res.json({ organization: org });
  });

  app.post('/api/platform/orgs/:orgId/teams', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const org = resolveAuthorizedOrg(req, res, user, 'teams:manage');
    if (!org) return;
    const body = req.body as { name?: string; description?: string };
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    if (!name) {
      res.status(400).json({ error: 'Team name is required.' });
      return;
    }
    const team = {
      id: `tm_${crypto.randomBytes(4).toString('hex')}`,
      name,
      description: typeof body.description === 'string' ? body.description.trim().slice(0, 240) : '',
      createdAt: new Date().toISOString(),
    };
    org.teams.push(team);
    org.updatedAt = new Date().toISOString();
    saveDb();
    res.status(201).json({ team, organization: org });
  });

  app.post('/api/platform/orgs/:orgId/resources', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const org = resolveAuthorizedOrg(req, res, user, 'resources:create');
    if (!org) return;
    const db = getDb();
    const plan = db.plans.find((p) => p.id === org.planId);
    if (plan && org.resources.filter((r) => r.type === 'dataset').length >= plan.limits.maxDatasets) {
      res.status(403).json({
        error: `Dataset registry limit reached on ${plan.name} plan (${plan.limits.maxDatasets}).`,
      });
      return;
    }
    const body = req.body as {
      type?: 'dataset' | 'project' | 'dashboard' | 'report' | 'indicator';
      title?: string;
      description?: string;
      sizeBytes?: number;
    };
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
    if (!title) {
      res.status(400).json({ error: 'Resource title is required.' });
      return;
    }
    const now = new Date().toISOString();
    const resource = {
      id: `res_${crypto.randomBytes(5).toString('hex')}`,
      orgId: org.id,
      type: body.type || 'dataset',
      title,
      description: typeof body.description === 'string' ? body.description.trim().slice(0, 500) : '',
      sizeBytes: typeof body.sizeBytes === 'number' && Number.isFinite(body.sizeBytes) ? Math.max(0, Math.round(body.sizeBytes)) : 0,
      createdBy: user.email,
      createdAt: now,
      updatedAt: now,
    };
    org.resources.unshift(resource);
    org.updatedAt = now;
    saveDb();
    res.status(201).json({ resource, organization: org });
  });

  app.delete('/api/platform/orgs/:orgId/resources/:resourceId', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const org = resolveAuthorizedOrg(req, res, user, 'resources:delete');
    if (!org) return;
    org.resources = org.resources.filter((r) => r.id !== req.params.resourceId);
    org.updatedAt = new Date().toISOString();
    saveDb();
    res.json({ organization: org });
  });

  app.get('/api/platform/orgs/:orgId/export', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const org = resolveAuthorizedOrg(req, res, user, 'org:export');
    if (!org) return;
    const db = getDb();
    res.json({
      exportedAt: new Date().toISOString(),
      organization: org,
      invoices: db.invoices.filter((i) => i.orgId === org.id),
      tickets: db.tickets.filter((t) => t.orgId === org.id),
      aiUsage: getAiUsageStats(org.id),
    });
  });

  // =========================================================================
  // 4. Subscriptions & Honest Billing (Never Simulates Payment Success)
  // =========================================================================

  app.post('/api/platform/orgs/:orgId/subscription', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const org = resolveAuthorizedOrg(req, res, user, 'org:billing');
    if (!org) return;

    const db = getDb();
    const body = req.body as {
      action?: 'subscribe' | 'start_trial' | 'cancel';
      planId?: string;
      billingCycle?: string;
      currency?: string;
      provider?: string;
    };

    if (body.action === 'cancel') {
      org.subscriptionStatus = 'cancelled';
      org.updatedAt = new Date().toISOString();
      appendPlatformAudit({
        actorId: user.id,
        actorEmail: user.email,
        orgId: org.id,
        action: 'Subscription cancelled',
        severity: 'info',
        details: 'Subscription set to cancelled status.',
      });
      saveDb();
      res.json({ organization: org, message: 'Subscription marked as cancelled.' });
      return;
    }

    const plan = db.plans.find((p) => p.id === body.planId && p.active);
    if (!plan) {
      res.status(404).json({ error: 'Selected subscription plan not found.' });
      return;
    }
    const currency = db.settings.supportedCurrencies.includes(body.currency || '')
      ? (body.currency as string)
      : org.billingCurrency;
    const cycle: 'annual' | 'monthly' = body.billingCycle === 'annual' ? 'annual' : 'monthly';
    const amount = cycle === 'annual' ? (plan.annualPrices[currency] ?? 0) : (plan.monthlyPrices[currency] ?? 0);

    if (plan.id === 'free' || (amount === 0 && plan.id !== 'enterprise')) {
      org.planId = plan.id;
      org.billingCurrency = currency;
      org.subscriptionStatus = 'active';
      org.trialEndsAt = null;
      org.updatedAt = new Date().toISOString();
      saveDb();
      res.json({ organization: org, message: `Switched to ${plan.name} plan.` });
      return;
    }

    if (body.action === 'start_trial' && plan.trialDays > 0) {
      org.planId = plan.id;
      org.billingCurrency = currency;
      org.subscriptionStatus = 'trial';
      org.trialEndsAt = new Date(Date.now() + plan.trialDays * 86400 * 1000).toISOString();
      org.updatedAt = new Date().toISOString();
      saveDb();
      res.json({ organization: org, message: `Started ${plan.trialDays}-day trial for ${plan.name}.` });
      return;
    }

    const provider: 'stripe' | 'paychangu' = body.provider === 'stripe' ? 'stripe' : 'paychangu';
    const gateways = getPaymentGatewayStatus();
    const invoice = {
      id: `inv_${crypto.randomBytes(5).toString('hex')}`,
      invoiceNumber: `OFD-${new Date().getUTCFullYear()}-${String(db.invoices.length + 1001)}`,
      orgId: org.id,
      orgName: org.name,
      planId: plan.id,
      planName: plan.name,
      amount,
      currency,
      billingCycle: cycle,
      provider: plan.id === 'enterprise' ? ('manual_invoice' as const) : provider,
      status: 'pending_gateway' as const,
      note:
        plan.id === 'enterprise'
          ? 'Enterprise custom quote requested. Awaiting sales invoicing.'
          : gateways[provider].configured
            ? `Ready for ${gateways[provider].label} checkout session.`
            : `${gateways[provider].label} merchant credentials are not configured on this server. No payment was processed.`,
      createdAt: new Date().toISOString(),
      paidAt: null,
    };
    db.invoices.unshift(invoice);
    saveDb();

    if (plan.id !== 'enterprise' && !gateways[provider].configured) {
      res.status(503).json({
        error: `${gateways[provider].label} is not yet configured with live merchant API keys (${provider === 'paychangu' ? 'PAYCHANGU_SECRET_KEY' : 'STRIPE_SECRET_KEY'}). A pending invoice (${invoice.invoiceNumber}) was logged without simulating payment.`,
        invoice,
        code: 'PAYMENT_GATEWAY_NOT_CONFIGURED',
      });
      return;
    }
    res.status(202).json({
      invoice,
      message:
        plan.id === 'enterprise'
          ? `Enterprise enquiry invoice ${invoice.invoiceNumber} logged.`
          : `Pending invoice ${invoice.invoiceNumber} created for checkout verification.`,
    });
  });

  // =========================================================================
  // 5. AI Usage Dashboard Endpoint
  // =========================================================================

  app.get('/api/platform/orgs/:orgId/ai-usage', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const org = resolveAuthorizedOrg(req, res, user);
    if (!org) return;
    const db = getDb();
    const plan = db.plans.find((p) => p.id === org.planId) || db.plans[0];
    res.json({
      orgId: org.id,
      planLimit: plan.limits.maxAiRequestsPerMonth,
      ...getAiUsageStats(org.id),
    });
  });

  // =========================================================================
  // 6. Support Tickets
  // =========================================================================

  app.get('/api/platform/tickets', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = getDb();
    if (userHasSuperAdminAccess(user)) {
      res.json({ tickets: db.tickets });
      return;
    }
    const orgIds = new Set(getUserOrganizations(user).map((o) => o.id));
    res.json({
      tickets: db.tickets.filter((t) => t.userId === user.id || (t.orgId && orgIds.has(t.orgId))),
    });
  });

  app.post('/api/platform/tickets', (req, res) => {
    const body = req.body as {
      orgId?: string;
      email?: string;
      subject?: string;
      category?: 'technical' | 'billing' | 'integrations' | 'security' | 'general';
      priority?: 'low' | 'normal' | 'high' | 'urgent';
      description?: string;
    };
    const user = resolveAuthenticatedUser(req);
    const email = user?.email || safeEmail(body.email);
    const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 140) : '';
    const description = typeof body.description === 'string' ? body.description.trim().slice(0, 4000) : '';
    if (!isValidEmail(email) || !subject || description.length < 10) {
      res.status(400).json({ error: 'Provide a valid email, subject, and description (min 10 characters).' });
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    const ticket = {
      id: `tkt_${crypto.randomBytes(5).toString('hex')}`,
      ticketNumber: `SUP-${String(db.tickets.length + 101)}`,
      orgId: typeof body.orgId === 'string' ? body.orgId : null,
      userId: user?.id ?? null,
      email,
      subject,
      category: body.category || 'general',
      priority: body.priority || 'normal',
      description,
      status: 'open' as const,
      replies: [],
      createdAt: now,
      updatedAt: now,
    };
    db.tickets.unshift(ticket);
    saveDb();
    res.status(201).json({ ticket });
  });

  app.post('/api/platform/tickets/:ticketId/replies', (req, res) => {
    const user = requireAuth(req, res);
    if (!user) return;
    const db = getDb();
    const ticket = db.tickets.find((t) => t.id === req.params.ticketId);
    if (!ticket) {
      res.status(404).json({ error: 'Support ticket not found.' });
      return;
    }
    const isAdmin = userHasSuperAdminAccess(user);
    const orgIds = new Set(getUserOrganizations(user).map((o) => o.id));
    if (!isAdmin && ticket.userId !== user.id && !(ticket.orgId && orgIds.has(ticket.orgId))) {
      res.status(403).json({ error: 'Access denied to this ticket.' });
      return;
    }
    const body = req.body as { message?: string; status?: 'open' | 'in_progress' | 'resolved' | 'closed' };
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 3000) : '';
    if (!message && !isAdmin) {
      res.status(400).json({ error: 'Reply message cannot be empty.' });
      return;
    }
    if (message) {
      ticket.replies.push({
        id: `rep_${crypto.randomBytes(4).toString('hex')}`,
        authorName: user.fullName,
        authorRole: isAdmin ? 'admin' : 'user',
        message,
        createdAt: new Date().toISOString(),
      });
    }
    if (isAdmin && body.status) {
      ticket.status = body.status;
    }
    ticket.updatedAt = new Date().toISOString();
    saveDb();
    res.json({ ticket });
  });

  // =========================================================================
  // 7. Super Administrator Control Centre
  // =========================================================================

  app.get('/api/platform/admin/overview', (req, res) => {
    const user = requireSuperAdmin(req, res);
    if (!user) return;
    const db = getDb();
    const storageBytes = db.organizations.reduce(
      (sum, o) => sum + o.resources.reduce((rs, r) => rs + r.sizeBytes, 0),
      0
    );
    res.json({
      metrics: {
        users: db.users.length,
        organizations: db.organizations.length,
        activeOrganizations: db.organizations.filter((o) => o.status === 'active').length,
        openTickets: db.tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
        newEnquiries: db.enquiries.filter((e) => e.status === 'new').length,
        invoicesPending: db.invoices.filter((i) => i.status === 'pending_gateway').length,
        storageMb: Number((storageBytes / (1024 * 1024)).toFixed(2)),
      },
      users: db.users.map(sanitizeUser),
      organizations: db.organizations,
      plans: db.plans,
      invoices: db.invoices.slice(0, 50),
      tickets: db.tickets.slice(0, 50),
      enquiries: db.enquiries.slice(0, 50),
      announcements: db.announcements,
      auditLogs: db.auditLogs.slice(0, 100),
      aiUsage: getAiUsageStats(null),
      backups: listBackupSnapshots(),
      gateways: getPaymentGatewayStatus(),
    });
  });

  app.patch('/api/platform/admin/plans/:planId', (req, res) => {
    const user = requireSuperAdmin(req, res);
    if (!user) return;
    const db = getDb();
    const plan = db.plans.find((p) => p.id === req.params.planId);
    if (!plan) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    const body = req.body as Partial<typeof plan>;
    if (typeof body.name === 'string' && body.name.trim()) plan.name = body.name.trim().slice(0, 60);
    if (typeof body.active === 'boolean') plan.active = body.active;
    if (body.monthlyPrices && typeof body.monthlyPrices === 'object') {
      plan.monthlyPrices = { ...plan.monthlyPrices, ...body.monthlyPrices };
    }
    if (body.annualPrices && typeof body.annualPrices === 'object') {
      plan.annualPrices = { ...plan.annualPrices, ...body.annualPrices };
    }
    if (body.limits && typeof body.limits === 'object') {
      plan.limits = { ...plan.limits, ...body.limits };
    }
    appendPlatformAudit({
      actorId: user.id,
      actorEmail: user.email,
      orgId: null,
      action: 'Plan updated',
      severity: 'info',
      details: `Updated pricing/limits for ${plan.name}`,
    });
    saveDb();
    res.json({ plan });
  });

  app.patch('/api/platform/admin/orgs/:orgId/status', (req, res) => {
    const user = requireSuperAdmin(req, res);
    if (!user) return;
    const db = getDb();
    const org = db.organizations.find((o) => o.id === req.params.orgId);
    if (!org) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }
    const body = req.body as { status?: 'active' | 'suspended' };
    if (body.status !== 'active' && body.status !== 'suspended') {
      res.status(400).json({ error: 'Invalid organization status.' });
      return;
    }
    org.status = body.status;
    org.updatedAt = new Date().toISOString();
    appendPlatformAudit({
      actorId: user.id,
      actorEmail: user.email,
      orgId: org.id,
      action: `Organization ${body.status}`,
      severity: 'security',
      details: `${org.name} status changed to ${body.status}`,
    });
    saveDb();
    res.json({ organization: org });
  });

  app.patch('/api/platform/admin/users/:userId/status', (req, res) => {
    const user = requireSuperAdmin(req, res);
    if (!user) return;
    if (req.params.userId === user.id) {
      res.status(400).json({ error: 'Cannot suspend the active super-admin session.' });
      return;
    }
    const db = getDb();
    const target = db.users.find((u) => u.id === req.params.userId);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const body = req.body as { status?: 'active' | 'suspended' };
    if (body.status !== 'active' && body.status !== 'suspended') {
      res.status(400).json({ error: 'Invalid user status.' });
      return;
    }
    target.status = body.status;
    saveDb();
    res.json({ user: sanitizeUser(target) });
  });

  app.post('/api/platform/admin/announcements', (req, res) => {
    const user = requireSuperAdmin(req, res);
    if (!user) return;
    const body = req.body as { title?: string; body?: string; severity?: 'info' | 'warning' | 'release' };
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const text = typeof body.body === 'string' ? body.body.trim().slice(0, 1000) : '';
    if (!title || !text) {
      res.status(400).json({ error: 'Title and message are required.' });
      return;
    }
    const db = getDb();
    const ann = {
      id: `ann_${crypto.randomBytes(4).toString('hex')}`,
      title,
      body: text,
      severity: body.severity || 'info',
      active: true,
      createdAt: new Date().toISOString(),
    };
    db.announcements.unshift(ann);
    saveDb();
    res.status(201).json({ announcement: ann });
  });

  app.post('/api/platform/admin/backups', (req, res) => {
    const user = requireSuperAdmin(req, res);
    if (!user) return;
    const snap = createBackupSnapshot('admin');
    appendPlatformAudit({
      actorId: user.id,
      actorEmail: user.email,
      orgId: null,
      action: 'Backup created',
      severity: 'info',
      details: snap.fileName,
    });
    saveDb();
    res.status(201).json({ backup: snap, backups: listBackupSnapshots() });
  });

  app.post('/api/platform/admin/backups/restore', (req, res) => {
    const user = requireSuperAdmin(req, res);
    if (!user) return;
    const body = req.body as { fileName?: string };
    try {
      restoreBackupSnapshot(String(body.fileName || ''));
      appendPlatformAudit({
        actorId: user.id,
        actorEmail: user.email,
        orgId: null,
        action: 'Backup restored',
        severity: 'security',
        details: String(body.fileName || ''),
      });
      saveDb();
      res.json({ ok: true, message: `Restored snapshot ${body.fileName}` });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to restore backup.' });
    }
  });
}
