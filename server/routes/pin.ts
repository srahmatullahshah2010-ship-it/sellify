import { Router } from 'express';
import { db } from '../db.ts';
import { hashSecret, verifySecret } from '../crypto.ts';
import { requireAuth, requirePinUnlocked } from '../middleware.ts';

export const pinRouter = Router();

const PIN_RE = /^(\d{4}|\d{6})$/;
const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

pinRouter.post('/setup', requireAuth, requirePinUnlocked, (req, res) => {
  const pin = String(req.body?.pin || '').trim();
  const confirmPin = String(req.body?.confirmPin || '').trim();
  const enableLock = req.body?.enableLock !== false;

  if (!PIN_RE.test(pin)) {
    res.status(400).json({ error: 'PIN must be exactly 4 or 6 numeric digits.' });
    return;
  }
  if (pin !== confirmPin) {
    res.status(400).json({ error: 'PIN and confirmation PIN do not match.' });
    return;
  }

  const userId = req.auth!.user.id;
  const existing = db.prepare(`SELECT user_id FROM pin_security WHERE user_id = ?`).get(userId);
  if (existing) {
    res.status(409).json({ error: 'PIN already configured. Use Change PIN instead.' });
    return;
  }

  const pinHash = hashSecret(pin);
  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO pin_security (user_id, pin_hash, pin_length, failed_attempts, locked_until)
       VALUES (?, ?, ?, 0, NULL)`
    ).run(userId, pinHash, pin.length);

    db.prepare(
      `INSERT INTO user_security_settings (user_id, pin_enabled, auto_lock_minutes, updated_at)
       VALUES (?, ?, 15, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET pin_enabled = excluded.pin_enabled, updated_at = datetime('now')`
    ).run(userId, enableLock ? 1 : 0);

    db.prepare(`UPDATE sessions SET pin_verified = 1, last_activity_at = ? WHERE id = ?`).run(
      Date.now(),
      req.auth!.sessionId
    );
  });
  tx();

  res.status(201).json({ message: 'Security PIN created and encrypted successfully.' });
});

pinRouter.post('/change', requireAuth, requirePinUnlocked, (req, res) => {
  const currentPin = String(req.body?.currentPin || '').trim();
  const newPin = String(req.body?.newPin || '').trim();
  const confirmPin = String(req.body?.confirmPin || '').trim();

  if (!PIN_RE.test(newPin)) {
    res.status(400).json({ error: 'New PIN must be exactly 4 or 6 numeric digits.' });
    return;
  }
  if (newPin !== confirmPin) {
    res.status(400).json({ error: 'New PIN and confirmation PIN do not match.' });
    return;
  }

  const userId = req.auth!.user.id;
  const pinRow = db
    .prepare(`SELECT pin_hash FROM pin_security WHERE user_id = ?`)
    .get(userId) as { pin_hash: string } | undefined;

  if (!pinRow || !verifySecret(currentPin, pinRow.pin_hash)) {
    res.status(400).json({ error: 'Current PIN is incorrect.' });
    return;
  }

  const newHash = hashSecret(newPin);
  db.prepare(
    `UPDATE pin_security
     SET pin_hash = ?, pin_length = ?, failed_attempts = 0, locked_until = NULL, updated_at = datetime('now')
     WHERE user_id = ?`
  ).run(newHash, newPin.length, userId);

  res.json({ message: 'Security PIN updated successfully.' });
});

pinRouter.patch('/settings', requireAuth, requirePinUnlocked, (req, res) => {
  const userId = req.auth!.user.id;
  const pinEnabled = req.body?.pinEnabled;
  const autoLockMinutes = Number(req.body?.autoLockMinutes);

  const hasPin = Boolean(db.prepare(`SELECT user_id FROM pin_security WHERE user_id = ?`).get(userId));
  if (pinEnabled === true && !hasPin) {
    res.status(400).json({ error: 'Please create a 4-digit or 6-digit PIN before enabling PIN Lock.' });
    return;
  }

  const allowedMinutes = [1, 5, 10, 15, 30, 60, 0];
  if (req.body?.autoLockMinutes !== undefined && !allowedMinutes.includes(autoLockMinutes)) {
    res.status(400).json({ error: 'Invalid auto-lock duration.' });
    return;
  }

  const current = db
    .prepare(`SELECT pin_enabled, auto_lock_minutes FROM user_security_settings WHERE user_id = ?`)
    .get(userId) as { pin_enabled: number; auto_lock_minutes: number } | undefined;

  const nextEnabled =
    typeof pinEnabled === 'boolean' ? (pinEnabled ? 1 : 0) : current?.pin_enabled ?? 0;
  const nextMinutes =
    req.body?.autoLockMinutes !== undefined
      ? autoLockMinutes
      : current?.auto_lock_minutes ?? 15;

  db.prepare(
    `INSERT INTO user_security_settings (user_id, pin_enabled, auto_lock_minutes, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET pin_enabled = excluded.pin_enabled, auto_lock_minutes = excluded.auto_lock_minutes, updated_at = datetime('now')`
  ).run(userId, nextEnabled, nextMinutes);

  if (nextEnabled === 1) {
    db.prepare(`UPDATE sessions SET pin_verified = 1, last_activity_at = ? WHERE id = ?`).run(
      Date.now(),
      req.auth!.sessionId
    );
  }

  res.json({
    message: 'Security settings updated.',
    pinEnabled: Boolean(nextEnabled),
    autoLockMinutes: nextMinutes,
  });
});

pinRouter.post('/verify', requireAuth, (req, res) => {
  const pin = String(req.body?.pin || '').trim();
  const userId = req.auth!.user.id;
  const now = Date.now();

  const pinRow = db
    .prepare(`SELECT pin_hash, failed_attempts, locked_until FROM pin_security WHERE user_id = ?`)
    .get(userId) as { pin_hash: string; failed_attempts: number; locked_until: number | null } | undefined;

  if (!pinRow) {
    res.status(400).json({ error: 'No PIN is configured for this account.' });
    return;
  }

  if (pinRow.locked_until && pinRow.locked_until > now) {
    const remainingSec = Math.ceil((pinRow.locked_until - now) / 1000);
    res.status(429).json({
      error: `Too many incorrect PIN attempts. Try again in ${Math.ceil(remainingSec / 60)} minute(s).`,
      lockedUntil: pinRow.locked_until,
      remainingSeconds: remainingSec,
    });
    return;
  }

  if (!PIN_RE.test(pin) || !verifySecret(pin, pinRow.pin_hash)) {
    const nextAttempts = (pinRow.locked_until && pinRow.locked_until <= now ? 0 : pinRow.failed_attempts) + 1;
    const lockedUntil = nextAttempts >= MAX_PIN_ATTEMPTS ? now + LOCKOUT_MS : null;

    db.prepare(
      `UPDATE pin_security SET failed_attempts = ?, locked_until = ?, updated_at = datetime('now') WHERE user_id = ?`
    ).run(nextAttempts, lockedUntil, userId);

    if (lockedUntil) {
      res.status(429).json({
        error: 'Maximum attempts reached. PIN verification temporarily locked for 15 minutes.',
        lockedUntil,
        remainingSeconds: Math.ceil(LOCKOUT_MS / 1000),
      });
      return;
    }

    res.status(401).json({
      error: `Incorrect PIN. ${MAX_PIN_ATTEMPTS - nextAttempts} attempt(s) remaining before temporary lockout.`,
      attemptsRemaining: MAX_PIN_ATTEMPTS - nextAttempts,
    });
    return;
  }

  db.transaction(() => {
    db.prepare(
      `UPDATE pin_security SET failed_attempts = 0, locked_until = NULL, updated_at = datetime('now') WHERE user_id = ?`
    ).run(userId);
    db.prepare(`UPDATE sessions SET pin_verified = 1, last_activity_at = ? WHERE id = ?`).run(
      now,
      req.auth!.sessionId
    );
  })();

  res.json({ message: 'PIN verified. Dashboard unlocked.' });
});

pinRouter.post('/lock', requireAuth, (req, res) => {
  if (!req.auth!.security.hasPin) {
    res.status(400).json({ error: 'Create a PIN first before locking the dashboard.' });
    return;
  }
  db.transaction(() => {
    db.prepare(
      `UPDATE user_security_settings SET pin_enabled = 1, updated_at = datetime('now') WHERE user_id = ?`
    ).run(req.auth!.user.id);
    db.prepare(`UPDATE sessions SET pin_verified = 0 WHERE id = ?`).run(req.auth!.sessionId);
  })();
  res.json({ message: 'Dashboard locked.' });
});

/**
 * Forgot PIN recovery: strictly verifies the user's primary account password
 * on the server before permitting a PIN reset.
 */
pinRouter.post('/recover', requireAuth, (req, res) => {
  const accountPassword = String(req.body?.accountPassword || '');
  const newPin = String(req.body?.newPin || '').trim();
  const confirmPin = String(req.body?.confirmPin || '').trim();

  if (!accountPassword) {
    res.status(400).json({ error: 'Account password is required to recover your PIN.' });
    return;
  }
  if (!PIN_RE.test(newPin)) {
    res.status(400).json({ error: 'New PIN must be 4 or 6 numeric digits.' });
    return;
  }
  if (newPin !== confirmPin) {
    res.status(400).json({ error: 'PIN and confirmation PIN do not match.' });
    return;
  }

  const userId = req.auth!.user.id;
  const userRow = db
    .prepare(`SELECT password_hash FROM users WHERE id = ?`)
    .get(userId) as { password_hash: string } | undefined;

  if (!userRow || !verifySecret(accountPassword, userRow.password_hash)) {
    res.status(401).json({ error: 'Account password verification failed.' });
    return;
  }

  const newPinHash = hashSecret(newPin);
  db.transaction(() => {
    db.prepare(
      `INSERT INTO pin_security (user_id, pin_hash, pin_length, failed_attempts, locked_until, updated_at)
       VALUES (?, ?, ?, 0, NULL, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         pin_hash = excluded.pin_hash,
         pin_length = excluded.pin_length,
         failed_attempts = 0,
         locked_until = NULL,
         updated_at = datetime('now')`
    ).run(userId, newPinHash, newPin.length);

    db.prepare(`UPDATE sessions SET pin_verified = 1, last_activity_at = ? WHERE id = ?`).run(
      Date.now(),
      req.auth!.sessionId
    );
  })();

  res.json({ message: 'PIN reset successfully via account password verification.' });
});
