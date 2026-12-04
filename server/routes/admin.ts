import { Router } from 'express';
import crypto from 'crypto';
import { db } from '../db.ts';
import { generateActivationCode } from '../crypto.ts';
import { getUserSubscription, requireAuth, requirePinUnlocked, requireSuperAdmin } from '../middleware.ts';

export const adminRouter = Router();

// Strictly enforced server-side authentication, PIN lock, and Super Admin email verification
adminRouter.use(requireAuth, requirePinUnlocked, requireSuperAdmin);

adminRouter.get('/overview', (_req, res) => {
  const users = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.email_verified, u.account_status, u.created_at,
              (SELECT COUNT(*) FROM stores s WHERE s.user_id = u.id) AS stores_count,
              (SELECT COUNT(*) FROM products p WHERE p.user_id = u.id) AS products_count,
              (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS orders_count
       FROM users u
       ORDER BY u.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const enrichedUsers = users.map((u) => ({
    ...u,
    subscription: getUserSubscription(String(u.id)),
  }));

  const codes = db
    .prepare(
      `SELECT ac.*,
              (SELECT GROUP_CONCAT(u.email, ', ')
               FROM activation_code_redemptions r
               JOIN users u ON u.id = r.user_id
               WHERE r.code_id = ac.id) AS redeemed_by_emails
       FROM activation_codes ac
       ORDER BY ac.created_at DESC`
    )
    .all();

  const settingsRows = db.prepare(`SELECT key, value FROM platform_settings`).all() as Array<{
    key: string;
    value: string;
  }>;
  const platformSettings = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]));

  res.json({
    users: enrichedUsers,
    codes,
    platformSettings,
  });
});

adminRouter.patch('/users/:userId/status', (req, res) => {
  const targetUserId = req.params.userId;
  const status = String(req.body?.status || '').trim();
  if (!['active', 'suspended'].includes(status)) {
    res.status(400).json({ error: 'Invalid account status.' });
    return;
  }

  if (targetUserId === req.auth!.user.id && status === 'suspended') {
    res.status(400).json({ error: 'You cannot suspend your own Super Admin account.' });
    return;
  }

  const result = db
    .prepare(`UPDATE users SET account_status = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(status, targetUserId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (status === 'suspended') {
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(targetUserId);
  }
  res.json({ message: `User account marked as ${status}.` });
});

adminRouter.post('/users/:userId/pro', (req, res) => {
  const targetUserId = req.params.userId;
  const action = String(req.body?.action || '').trim(); // 'activate' | 'deactivate'
  const durationDays = req.body?.durationDays ? Number(req.body.durationDays) : null;
  const notes = String(req.body?.notes || '').trim().slice(0, 200);

  const user = db.prepare(`SELECT id, email FROM users WHERE id = ?`).get(targetUserId) as
    | { id: string; email: string }
    | undefined;
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (action === 'deactivate') {
    db.prepare(`UPDATE sellify_pro_activations SET is_active = 0 WHERE user_id = ? AND is_active = 1`).run(
      targetUserId
    );
    res.json({ message: `SELLIFY PRO deactivated for ${user.email}.` });
    return;
  }

  if (action === 'activate') {
    const expiresAt =
      durationDays && Number.isFinite(durationDays) && durationDays > 0
        ? new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString()
        : null;

    db.transaction(() => {
      db.prepare(`UPDATE sellify_pro_activations SET is_active = 0 WHERE user_id = ? AND is_active = 1`).run(
        targetUserId
      );
      db.prepare(
        `INSERT INTO sellify_pro_activations
         (id, user_id, plan, activation_type, code_id, activated_by, expires_at, is_active, notes)
         VALUES (?, ?, 'pro', 'manual', NULL, ?, ?, 1, ?)`
      ).run(
        crypto.randomUUID(),
        targetUserId,
        req.auth!.user.email,
        expiresAt,
        notes || (expiresAt ? `Manual PRO (${durationDays} days)` : 'Manual Lifetime PRO')
      );
    })();

    res.json({ message: `SELLIFY PRO activated for ${user.email}.` });
    return;
  }

  res.status(400).json({ error: 'Invalid PRO action.' });
});

adminRouter.post('/codes', (req, res) => {
  const codeType = String(req.body?.codeType || '').trim();
  const allowedTypes = ['lifetime', 'expiring', 'one_time', 'daily_one_time'];
  if (!allowedTypes.includes(codeType)) {
    res.status(400).json({ error: 'Invalid activation code type.' });
    return;
  }

  const quantity = Math.min(20, Math.max(1, Math.floor(Number(req.body?.quantity) || 1)));
  const durationDays =
    req.body?.durationDays !== undefined && req.body.durationDays !== ''
      ? Math.max(1, Math.floor(Number(req.body.durationDays)))
      : codeType === 'expiring'
        ? 30
        : null;
  const maxUses =
    codeType === 'one_time' || codeType === 'daily_one_time'
      ? 1
      : Math.max(1, Math.floor(Number(req.body?.maxUses) || 1));

  let codeExpiresAt: string | null = null;
  if (req.body?.expiresAt) {
    const parsed = new Date(String(req.body.expiresAt));
    if (!Number.isNaN(parsed.getTime())) {
      codeExpiresAt = parsed.toISOString();
    }
  } else if (codeType === 'daily_one_time') {
    // Daily one-time code expires at end of current UTC day (24h window max)
    const endOfDay = new Date();
    endOfDay.setUTCHours(23, 59, 59, 999);
    codeExpiresAt = endOfDay.toISOString();
  }

  const notes = String(req.body?.notes || '').trim().slice(0, 200);
  const prefix =
    codeType === 'lifetime'
      ? 'LIFE'
      : codeType === 'daily_one_time'
        ? 'DAY1'
        : codeType === 'one_time'
          ? 'ONCE'
          : 'PRO';

  const insert = db.prepare(
    `INSERT INTO activation_codes
     (id, code, code_type, duration_days, expires_at, max_uses, uses_count, is_revoked, created_by_email, notes)
     VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
  );

  const createdCodes: Array<Record<string, unknown>> = [];
  db.transaction(() => {
    for (let i = 0; i < quantity; i++) {
      let code = generateActivationCode(prefix);
      while (db.prepare(`SELECT id FROM activation_codes WHERE code = ?`).get(code)) {
        code = generateActivationCode(prefix);
      }
      const id = crypto.randomUUID();
      insert.run(
        id,
        code,
        codeType,
        durationDays,
        codeExpiresAt,
        maxUses,
        req.auth!.user.email,
        notes
      );
      createdCodes.push(
        db.prepare(`SELECT * FROM activation_codes WHERE id = ?`).get(id) as Record<string, unknown>
      );
    }
  })();

  res.status(201).json({
    message: `Generated ${createdCodes.length} unique activation code(s).`,
    codes: createdCodes,
  });
});

adminRouter.post('/codes/:codeId/revoke', (req, res) => {
  const result = db
    .prepare(
      `UPDATE activation_codes SET is_revoked = 1, revoked_at = datetime('now') WHERE id = ? AND is_revoked = 0`
    )
    .run(req.params.codeId);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Activation code not found or already revoked.' });
    return;
  }

  res.json({ message: 'Activation code revoked.' });
});

adminRouter.patch('/settings', (req, res) => {
  const allowedKeys = new Set([
    'platform_name',
    'allow_signups',
    'free_max_stores',
    'free_max_products',
    'support_email',
    'maintenance_mode',
  ]);

  const updates = req.body && typeof req.body === 'object' ? req.body : {};
  const upsert = db.prepare(
    `INSERT INTO platform_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );

  db.transaction(() => {
    for (const [key, val] of Object.entries(updates)) {
      if (allowedKeys.has(key)) {
        upsert.run(key, String(val).slice(0, 120));
      }
    }
  })();

  res.json({ message: 'Platform settings updated.' });
});
