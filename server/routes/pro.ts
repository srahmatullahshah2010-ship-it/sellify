import { Router } from 'express';
import crypto from 'crypto';
import { db } from '../db.ts';
import { requireAuth, requirePinUnlocked } from '../middleware.ts';

export const proRouter = Router();

proRouter.get('/status', requireAuth, requirePinUnlocked, (req, res) => {
  const history = db
    .prepare(
      `SELECT id, plan, activation_type, activated_by, activated_at, expires_at, is_active, notes
       FROM sellify_pro_activations
       WHERE user_id = ?
       ORDER BY activated_at DESC
       LIMIT 10`
    )
    .all(req.auth!.user.id);

  res.json({
    subscription: req.auth!.subscription,
    history,
  });
});

proRouter.post('/activate', requireAuth, requirePinUnlocked, (req, res) => {
  const rawCode = String(req.body?.code || '').trim().toUpperCase();
  if (!rawCode) {
    res.status(400).json({ error: 'Please enter a valid SELLIFY PRO activation code.' });
    return;
  }

  const userId = req.auth!.user.id;

  try {
    const result = db.transaction(() => {
      const codeRow = db
        .prepare(
          `SELECT id, code, code_type, duration_days, expires_at, max_uses, uses_count, is_revoked, created_at
           FROM activation_codes
           WHERE UPPER(code) = ?`
        )
        .get(rawCode) as
        | {
            id: string;
            code: string;
            code_type: 'lifetime' | 'expiring' | 'one_time' | 'daily_one_time';
            duration_days: number | null;
            expires_at: string | null;
            max_uses: number;
            uses_count: number;
            is_revoked: number;
            created_at: string;
          }
        | undefined;

      if (!codeRow) {
        throw new Error('INVALID_CODE');
      }
      if (codeRow.is_revoked) {
        throw new Error('REVOKED_CODE');
      }
      if (codeRow.expires_at && new Date(codeRow.expires_at).getTime() <= Date.now()) {
        throw new Error('EXPIRED_CODE');
      }
      if (codeRow.uses_count >= codeRow.max_uses) {
        throw new Error('USED_CODE');
      }

      // Daily one-time code must be used on the same UTC day it was issued (or within its expiry) and only once
      if (codeRow.code_type === 'daily_one_time') {
        const createdDay = codeRow.created_at.slice(0, 10);
        const todayDay = new Date().toISOString().slice(0, 10);
        if (createdDay !== todayDay && !codeRow.expires_at) {
          throw new Error('EXPIRED_CODE');
        }
        if (codeRow.uses_count >= 1) {
          throw new Error('USED_CODE');
        }
      }

      const alreadyRedeemedByUser = db
        .prepare(`SELECT id FROM activation_code_redemptions WHERE code_id = ? AND user_id = ?`)
        .get(codeRow.id, userId);
      if (alreadyRedeemedByUser) {
        throw new Error('ALREADY_REDEEMED');
      }

      let proExpiresAt: string | null = null;
      if (codeRow.code_type === 'expiring' && codeRow.duration_days && codeRow.duration_days > 0) {
        proExpiresAt = new Date(Date.now() + codeRow.duration_days * 24 * 60 * 60 * 1000).toISOString();
      } else if (codeRow.code_type === 'daily_one_time') {
        const days = codeRow.duration_days && codeRow.duration_days > 0 ? codeRow.duration_days : 30;
        proExpiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
      } else if (codeRow.code_type === 'one_time' && codeRow.duration_days && codeRow.duration_days > 0) {
        proExpiresAt = new Date(Date.now() + codeRow.duration_days * 24 * 60 * 60 * 1000).toISOString();
      }

      // Update code usage atomically
      const updateCode = db
        .prepare(
          `UPDATE activation_codes
           SET uses_count = uses_count + 1
           WHERE id = ? AND is_revoked = 0 AND uses_count < max_uses`
        )
        .run(codeRow.id);

      if (updateCode.changes === 0) {
        throw new Error('USED_CODE');
      }

      db.prepare(
        `INSERT INTO activation_code_redemptions (id, code_id, user_id) VALUES (?, ?, ?)`
      ).run(crypto.randomUUID(), codeRow.id, userId);

      // Deactivate previous active plan
      db.prepare(`UPDATE sellify_pro_activations SET is_active = 0 WHERE user_id = ? AND is_active = 1`).run(
        userId
      );

      const activationId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO sellify_pro_activations
         (id, user_id, plan, activation_type, code_id, activated_by, expires_at, is_active, notes)
         VALUES (?, ?, 'pro', ?, ?, 'code', ?, 1, ?)`
      ).run(
        activationId,
        userId,
        codeRow.code_type,
        codeRow.id,
        proExpiresAt,
        `Activated with code ${codeRow.code}`
      );

      return {
        activationType: codeRow.code_type,
        expiresAt: proExpiresAt,
      };
    })();

    res.json({
      message: 'SELLIFY PRO activated successfully!',
      ...result,
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'INVALID_CODE') {
      res.status(404).json({ error: 'Activation code not found.' });
    } else if (code === 'REVOKED_CODE') {
      res.status(400).json({ error: 'This activation code has been revoked.' });
    } else if (code === 'EXPIRED_CODE') {
      res.status(400).json({ error: 'This activation code has expired.' });
    } else if (code === 'USED_CODE') {
      res.status(400).json({ error: 'This activation code has already reached its usage limit.' });
    } else if (code === 'ALREADY_REDEEMED') {
      res.status(400).json({ error: 'You have already redeemed this activation code.' });
    } else {
      res.status(500).json({ error: 'Unable to activate SELLIFY PRO.' });
    }
  }
});
