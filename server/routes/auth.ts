import { Router } from 'express';
import crypto from 'crypto';
import { db } from '../db.ts';
import { generateRandomToken, hashSecret, hashToken, verifySecret } from '../crypto.ts';
import {
  clearSessionCookie,
  isSuperAdminEmail,
  requireAuth,
  requirePinUnlocked,
  setSessionCookie,
} from '../middleware.ts';

export const authRouter = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function createSession(userId: string, pinEnabled: boolean): string {
  const sessionId = crypto.randomUUID();
  const rawToken = generateRandomToken(32);
  const tokenHash = hashToken(rawToken);
  const now = Date.now();
  const expiresAt = now + 7 * 24 * 60 * 60 * 1000;

  db.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, pin_verified, last_activity_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(sessionId, userId, tokenHash, pinEnabled ? 0 : 1, now, expiresAt);

  return rawToken;
}

authRouter.post('/signup', (req, res) => {
  const allowSignups = db
    .prepare(`SELECT value FROM platform_settings WHERE key = 'allow_signups'`)
    .get() as { value: string } | undefined;

  if (allowSignups && allowSignups.value === 'false') {
    res.status(403).json({ error: 'New registrations are currently paused by the administrator.' });
    return;
  }

  const fullName = String(req.body?.fullName || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (fullName.length < 2 || fullName.length > 80) {
    res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
    return;
  }
  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const userId = crypto.randomUUID();
  const passwordHash = hashSecret(password);
  const verifyToken = generateRandomToken(24);
  const verifyTokenHash = hashToken(verifyToken);

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO users (id, full_name, email, password_hash, email_verified, verification_token_hash)
       VALUES (?, ?, ?, ?, 0, ?)`
    ).run(userId, fullName, email, passwordHash, verifyTokenHash);

    db.prepare(
      `INSERT INTO user_security_settings (user_id, pin_enabled, auto_lock_minutes)
       VALUES (?, 0, 15)`
    ).run(userId);
  });
  tx();

  const rawToken = createSession(userId, false);
  setSessionCookie(req, res, rawToken);

  res.status(201).json({
    message: 'Account created successfully.',
    verificationTokenPreview: verifyToken,
    user: {
      id: userId,
      full_name: fullName,
      email,
      email_verified: 0,
      isSuperAdmin: isSuperAdminEmail(email),
    },
  });
});

authRouter.post('/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!EMAIL_RE.test(email) || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const user = db
    .prepare(
      `SELECT id, full_name, email, password_hash, email_verified, account_status
       FROM users WHERE email = ?`
    )
    .get(email) as
    | {
        id: string;
        full_name: string;
        email: string;
        password_hash: string;
        email_verified: number;
        account_status: string;
      }
    | undefined;

  if (!user || !verifySecret(password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (user.account_status !== 'active') {
    res.status(403).json({ error: 'This account has been suspended.' });
    return;
  }

  const sec = db
    .prepare(`SELECT pin_enabled FROM user_security_settings WHERE user_id = ?`)
    .get(user.id) as { pin_enabled: number } | undefined;
  const hasPin = Boolean(db.prepare(`SELECT user_id FROM pin_security WHERE user_id = ?`).get(user.id));
  const pinEnabled = Boolean(sec?.pin_enabled && hasPin);

  const rawToken = createSession(user.id, pinEnabled);
  setSessionCookie(req, res, rawToken);

  res.json({
    message: 'Signed in successfully.',
    pinRequired: pinEnabled,
    user: {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      email_verified: user.email_verified,
      isSuperAdmin: isSuperAdminEmail(user.email),
    },
  });
});

authRouter.post('/logout', (req, res) => {
  const rawToken = req.cookies?.sellify_sid;
  if (rawToken && typeof rawToken === 'string') {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(hashToken(rawToken));
  }
  clearSessionCookie(req, res);
  res.json({ message: 'Logged out successfully.' });
});

authRouter.get('/me', requireAuth, (req, res) => {
  const auth = req.auth!;
  // When PIN lock is active and unverified, return ONLY lock metadata (no private business/subscription details)
  if (auth.security.pinEnabled && !auth.security.pinVerified) {
    res.json({
      authenticated: true,
      pinLocked: true,
      user: {
        id: auth.user.id,
        full_name: auth.user.full_name,
        email: auth.user.email,
        email_verified: auth.user.email_verified,
        isSuperAdmin: false,
      },
      security: auth.security,
      subscription: null,
    });
    return;
  }

  res.json({
    authenticated: true,
    pinLocked: false,
    user: auth.user,
    security: auth.security,
    subscription: auth.subscription,
  });
});

authRouter.post('/verify-email', (req, res) => {
  const token = String(req.body?.token || '').trim();
  if (!token) {
    res.status(400).json({ error: 'Verification token is required.' });
    return;
  }
  const tokenHash = hashToken(token);
  const user = db
    .prepare(`SELECT id FROM users WHERE verification_token_hash = ?`)
    .get(tokenHash) as { id: string } | undefined;

  if (!user) {
    res.status(400).json({ error: 'Invalid or already used verification token.' });
    return;
  }

  db.prepare(
    `UPDATE users SET email_verified = 1, verification_token_hash = NULL, updated_at = datetime('now') WHERE id = ?`
  ).run(user.id);

  res.json({ message: 'Email address verified successfully.' });
});

authRouter.post('/resend-verification', requireAuth, (req, res) => {
  const userId = req.auth!.user.id;
  if (req.auth!.user.email_verified) {
    res.json({ message: 'Email is already verified.' });
    return;
  }
  const verifyToken = generateRandomToken(24);
  db.prepare(`UPDATE users SET verification_token_hash = ? WHERE id = ?`).run(
    hashToken(verifyToken),
    userId
  );
  res.json({
    message: 'Verification token generated. Check your verification link below.',
    verificationTokenPreview: verifyToken,
  });
});

authRouter.post('/forgot-password', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  const user = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email) as
    | { id: string }
    | undefined;

  if (!user) {
    // Return uniform response to prevent account enumeration
    res.json({
      message: 'If an account exists for this email, a password reset code has been generated.',
    });
    return;
  }

  const resetToken = generateRandomToken(20);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  db.prepare(
    `UPDATE users SET reset_token_hash = ?, reset_expires_at = ? WHERE id = ?`
  ).run(hashToken(resetToken), expiresAt, user.id);

  res.json({
    message: 'Password reset token generated (valid for 30 minutes).',
    resetTokenPreview: resetToken,
  });
});

authRouter.post('/reset-password', (req, res) => {
  const token = String(req.body?.token || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!token || newPassword.length < 8) {
    res.status(400).json({ error: 'Valid reset token and password (min 8 characters) are required.' });
    return;
  }

  const user = db
    .prepare(`SELECT id, reset_expires_at FROM users WHERE reset_token_hash = ?`)
    .get(hashToken(token)) as { id: string; reset_expires_at: string | null } | undefined;

  if (!user || !user.reset_expires_at || new Date(user.reset_expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Reset token is invalid or has expired.' });
    return;
  }

  const newHash = hashSecret(newPassword);
  db.transaction(() => {
    db.prepare(
      `UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL, updated_at = datetime('now') WHERE id = ?`
    ).run(newHash, user.id);
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(user.id);
  })();

  res.json({ message: 'Password reset successfully. You can now sign in with your new password.' });
});

authRouter.post('/change-password', requireAuth, requirePinUnlocked, (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');

  if (newPassword.length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters.' });
    return;
  }

  const user = db
    .prepare(`SELECT password_hash FROM users WHERE id = ?`)
    .get(req.auth!.user.id) as { password_hash: string };

  if (!verifySecret(currentPassword, user.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }

  db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
    hashSecret(newPassword),
    req.auth!.user.id
  );
  res.json({ message: 'Password updated successfully.' });
});

authRouter.patch('/profile', requireAuth, requirePinUnlocked, (req, res) => {
  const fullName = String(req.body?.fullName || '').trim();
  if (fullName.length < 2 || fullName.length > 80) {
    res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
    return;
  }
  db.prepare(`UPDATE users SET full_name = ?, updated_at = datetime('now') WHERE id = ?`).run(
    fullName,
    req.auth!.user.id
  );
  res.json({ message: 'Profile updated successfully.' });
});
