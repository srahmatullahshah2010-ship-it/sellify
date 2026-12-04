import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';
import { hashToken } from './crypto.ts';

export const SESSION_COOKIE_NAME = 'sellify_sid';

export interface AuthUser {
  id: string;
  full_name: string;
  email: string;
  email_verified: number;
  account_status: 'active' | 'suspended';
  created_at: string;
  isSuperAdmin: boolean;
}

export interface AuthSubscription {
  plan: 'free' | 'pro';
  isPro: boolean;
  activationType: string | null;
  expiresAt: string | null;
  activatedAt: string | null;
  activatedBy: string | null;
}

export interface AuthSecurity {
  pinEnabled: boolean;
  hasPin: boolean;
  pinLength: number | null;
  autoLockMinutes: number;
  pinVerified: boolean;
  lockedUntil: number | null;
}

export interface AuthContext {
  user: AuthUser;
  sessionId: string;
  security: AuthSecurity;
  subscription: AuthSubscription;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function isSuperAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const configured = (process.env.SUPER_ADMIN_EMAIL || 'rahmatullahshah2010@gmail.com')
    .trim()
    .toLowerCase();
  return normalized === 'rahmatullahshah2010@gmail.com' || normalized === configured;
}

export function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps,
    path: '/',
  });
}

export function getUserSubscription(userId: string): AuthSubscription {
  const row = db
    .prepare(
      `SELECT id, plan, activation_type, expires_at, activated_at, activated_by
       FROM sellify_pro_activations
       WHERE user_id = ? AND is_active = 1
       ORDER BY activated_at DESC
       LIMIT 1`
    )
    .get(userId) as
    | {
        id: string;
        plan: string;
        activation_type: string;
        expires_at: string | null;
        activated_at: string;
        activated_by: string;
      }
    | undefined;

  if (!row) {
    return {
      plan: 'free',
      isPro: false,
      activationType: null,
      expiresAt: null,
      activatedAt: null,
      activatedBy: null,
    };
  }

  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare(`UPDATE sellify_pro_activations SET is_active = 0 WHERE id = ?`).run(row.id);
    return {
      plan: 'free',
      isPro: false,
      activationType: null,
      expiresAt: null,
      activatedAt: null,
      activatedBy: null,
    };
  }

  return {
    plan: 'pro',
    isPro: true,
    activationType: row.activation_type,
    expiresAt: row.expires_at,
    activatedAt: row.activated_at,
    activatedBy: row.activated_by,
  };
}

export function verifyCsrfHeader(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const xrw = req.headers['x-requested-with'];
  if (xrw === 'XMLHttpRequest') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through to 403
    }
  }
  res.status(403).json({ error: 'Invalid request origin or missing security header.' });
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (!rawToken || typeof rawToken !== 'string') {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const tokenHash = hashToken(rawToken);
  const now = Date.now();

  const sessionRow = db
    .prepare(
      `SELECT s.id AS session_id, s.pin_verified, s.last_activity_at, s.expires_at,
              u.id, u.full_name, u.email, u.email_verified, u.account_status, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        session_id: string;
        pin_verified: number;
        last_activity_at: number;
        expires_at: number;
        id: string;
        full_name: string;
        email: string;
        email_verified: number;
        account_status: 'active' | 'suspended';
        created_at: string;
      }
    | undefined;

  if (!sessionRow || sessionRow.expires_at <= now) {
    if (sessionRow) {
      db.prepare(`DELETE FROM sessions WHERE id = ?`).run(sessionRow.session_id);
    }
    clearSessionCookie(req, res);
    res.status(401).json({ error: 'Session expired. Please log in again.' });
    return;
  }

  if (sessionRow.account_status !== 'active') {
    res.status(403).json({ error: 'Your account is suspended. Contact support.' });
    return;
  }

  const secRow = db
    .prepare(`SELECT pin_enabled, auto_lock_minutes FROM user_security_settings WHERE user_id = ?`)
    .get(sessionRow.id) as { pin_enabled: number; auto_lock_minutes: number } | undefined;

  const pinRow = db
    .prepare(`SELECT pin_length, locked_until FROM pin_security WHERE user_id = ?`)
    .get(sessionRow.id) as { pin_length: number; locked_until: number | null } | undefined;

  const pinEnabled = Boolean(secRow?.pin_enabled && pinRow);
  const autoLockMinutes = secRow?.auto_lock_minutes ?? 15;
  let pinVerified = Boolean(sessionRow.pin_verified);

  // Enforce server-side inactivity auto-lock
  if (pinEnabled && pinVerified && autoLockMinutes > 0) {
    const elapsedMs = now - sessionRow.last_activity_at;
    if (elapsedMs > autoLockMinutes * 60 * 1000) {
      pinVerified = false;
      db.prepare(`UPDATE sessions SET pin_verified = 0 WHERE id = ?`).run(sessionRow.session_id);
    }
  }

  // Only refresh activity timestamp if unlocked or PIN is not enabled
  if (!pinEnabled || pinVerified) {
    db.prepare(`UPDATE sessions SET last_activity_at = ? WHERE id = ?`).run(now, sessionRow.session_id);
  }

  const lockedUntil = pinRow?.locked_until && pinRow.locked_until > now ? pinRow.locked_until : null;

  req.auth = {
    user: {
      id: sessionRow.id,
      full_name: sessionRow.full_name,
      email: sessionRow.email,
      email_verified: sessionRow.email_verified,
      account_status: sessionRow.account_status,
      created_at: sessionRow.created_at,
      isSuperAdmin: isSuperAdminEmail(sessionRow.email),
    },
    sessionId: sessionRow.session_id,
    security: {
      pinEnabled,
      hasPin: Boolean(pinRow),
      pinLength: pinRow?.pin_length ?? null,
      autoLockMinutes,
      pinVerified: !pinEnabled || pinVerified,
      lockedUntil,
    },
    subscription: getUserSubscription(sessionRow.id),
  };

  next();
}

export function requirePinUnlocked(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.auth.security.pinEnabled && !req.auth.security.pinVerified) {
    res.status(403).json({
      error: 'Dashboard is locked. Enter your security PIN to continue.',
      code: 'PIN_REQUIRED',
    });
    return;
  }
  next();
}

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.auth.security.pinEnabled && !req.auth.security.pinVerified) {
    res.status(403).json({ error: 'Verify your security PIN first.', code: 'PIN_REQUIRED' });
    return;
  }
  if (!req.auth.user.isSuperAdmin) {
    res.status(403).json({ error: 'Forbidden: Super Admin privileges required.' });
    return;
  }
  next();
}

export function sanitizeImageUrl(url: string | undefined | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/uploads/') || trimmed.startsWith('/src/assets/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}
