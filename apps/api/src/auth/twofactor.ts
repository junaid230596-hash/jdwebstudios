import { randomBytes } from 'node:crypto';
import type { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { decrypt, encrypt, encryptionKey } from '../lm/crypto.js';
import { hashToken, verifyPassword } from './password.js';
import { requireInternal, wrap } from './middleware.js';
import { matchStep, newSecret } from './totp.js';

/** Accepts a current authenticator code (never twice) or an unused recovery code. */
export async function checkSecondFactor(db: Db, userId: string, input: string): Promise<boolean> {
  const code = input.replace(/[\s-]/g, '').toLowerCase();
  if (/^\d{6}$/.test(code)) {
    const u = (await db.query('SELECT totp_secret_enc FROM users WHERE id = $1', [userId])).rows[0];
    const key = encryptionKey(); if (!u?.totp_secret_enc || !key) return false;
    const step = matchStep(decrypt(u.totp_secret_enc, key), code); if (step === null) return false;
    return (await db.query('UPDATE users SET totp_last_step = $2 WHERE id = $1 AND (totp_last_step IS NULL OR totp_last_step < $2) RETURNING id', [userId, step])).rows.length > 0;
  }
  return (await db.query('UPDATE users SET totp_recovery = array_remove(totp_recovery, $2) WHERE id = $1 AND $2 = ANY(totp_recovery) RETURNING id', [userId, hashToken(code)])).rows.length > 0;
}

export function twoFactorRoutes(r: Router, db: Db) {
  const passwordOk = async (id: string, pw: unknown) => typeof pw === 'string' && pw.length <= 128 &&
    verifyPassword(pw, (await db.query('SELECT password_hash FROM users WHERE id = $1', [id])).rows[0].password_hash);
  const state = async (id: string) => (await db.query('SELECT email, totp_enabled_at FROM users WHERE id = $1', [id])).rows[0];

  r.post('/2fa/setup', requireInternal, wrap(async (req, res) => {
    const id = req.auth!.user.id; const u = await state(id); const key = encryptionKey();
    if (!key) return void res.status(503).json({ error: 'Set LM_ENCRYPTION_KEY on the API before turning this on.' });
    if (u.totp_enabled_at) return void res.status(409).json({ error: 'Two-factor sign-in is already on.' });
    if (!(await passwordOk(id, req.body?.password))) return void res.status(400).json({ error: 'Password is incorrect.' });
    const secret = newSecret();
    await db.query('UPDATE users SET totp_secret_enc = $2, totp_last_step = NULL WHERE id = $1', [id, encrypt(secret, key)]);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ secret, uri: `otpauth://totp/${encodeURIComponent(`JD Central:${u.email}`)}?secret=${secret}&issuer=${encodeURIComponent('JD Central')}` });
  }));

  r.post('/2fa/enable', requireInternal, wrap(async (req, res) => {
    const id = req.auth!.user.id; const code = z.string().regex(/^\d{6}$/).safeParse(req.body?.code);
    if ((await state(id)).totp_enabled_at || !code.success || !(await checkSecondFactor(db, id, code.data)))
      return void res.status(400).json({ error: 'That code is not valid. Check the time on your phone and try again.' });
    const codes = Array.from({ length: 8 }, () => randomBytes(5).toString('hex'));
    await db.query('UPDATE users SET totp_enabled_at = now(), totp_recovery = $2 WHERE id = $1', [id, codes.map(hashToken)]);
    await db.query('DELETE FROM sessions WHERE user_id = $1 AND id <> $2', [id, req.auth!.sessionId]);
    await audit(db, { userId: id, action: '2fa.enabled', ip: req.ip });
    res.setHeader('Cache-Control', 'no-store'); res.json({ recoveryCodes: codes });
  }));

  r.post('/2fa/disable', requireInternal, wrap(async (req, res) => {
    const id = req.auth!.user.id;
    if (!(await passwordOk(id, req.body?.password)) || !(await checkSecondFactor(db, id, String(req.body?.code ?? ''))))
      return void res.status(400).json({ error: 'Password or code is incorrect.' });
    await db.query(`UPDATE users SET totp_secret_enc = NULL, totp_enabled_at = NULL, totp_last_step = NULL, totp_recovery = '{}' WHERE id = $1`, [id]);
    await audit(db, { userId: id, action: '2fa.disabled', ip: req.ip });
    res.json({ ok: true });
  }));
}
