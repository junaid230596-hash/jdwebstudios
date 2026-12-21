import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import type { Mailer } from '../mailer.js';
import { fakeVerify, hashPassword, hashToken, newToken, passwordSchema, verifyPassword } from './password.js';
import { checkSecondFactor, twoFactorRoutes } from './twofactor.js';
import { SESSION_COOKIE, loadSession, readCookie, requireAuth, wrap } from './middleware.js';

export interface AuthOptions { db: Db; mailer: Mailer; adminUrl: string; portalUrl: string; secureCookie: boolean; sessionHours: number; loginLimit: number }

const GENERIC_LOGIN_ERROR = 'Invalid email or password, or too many attempts. Try again in 15 minutes.';
const loginSchema = z.object({ email: z.string().trim().toLowerCase().email().max(254), password: z.string().min(1).max(128), code: z.string().max(32).optional() });

export function authRouter(o: AuthOptions) {
  const { db } = o;
  const r = Router();
  const limiter = (limit: number, msg: string) => rateLimit({ windowMs: 15 * 60_000, limit, standardHeaders: true, legacyHeaders: false, message: { error: msg } });
  r.use(loadSession(db));

  // Failures are counted per email AND address, so a stranger cannot easily lock the owner out.
  const perPair = rateLimit({ windowMs: 15 * 60_000, limit: 5, skipSuccessfulRequests: true, standardHeaders: false, legacyHeaders: false,
    keyGenerator: (req) => `${String(req.body?.email ?? '').trim().toLowerCase()}|${req.ip}`, statusCode: 401, message: { error: GENERIC_LOGIN_ERROR } });
  twoFactorRoutes(r, db);

  r.post('/login', limiter(o.loginLimit, 'Too many sign-in attempts. Try again later.'), perPair, wrap(async (req, res) => {
    const p = loginSchema.safeParse(req.body);
    if (!p.success) return void res.status(400).json({ error: 'Enter your email and password.' });
    const { email, password, code } = p.data;
    const found = await db.query('SELECT id, password_hash, is_active, locked_until, totp_enabled_at FROM users WHERE email = $1', [email]);
    const u = found.rows[0];
    const locked = u?.locked_until && new Date(u.locked_until) > new Date();
    if (!u || !u.is_active || locked) {
      await fakeVerify(password);
      await audit(db, { userId: u?.id, action: 'login.failed', ip: req.ip, meta: { reason: !u ? 'unknown' : locked ? 'locked' : 'inactive' } });
      return void res.status(401).json({ error: GENERIC_LOGIN_ERROR });
    }
    // The account-wide lock is a backstop against guessing from many addresses.
    const fail = async (reason: string) => {
      await db.query(
        `UPDATE users SET locked_until = CASE WHEN failed_attempts + 1 >= 20 THEN now() + interval '15 minutes' ELSE locked_until END,
                failed_attempts = CASE WHEN failed_attempts + 1 >= 20 THEN 0 ELSE failed_attempts + 1 END WHERE id = $1`, [u.id]);
      await audit(db, { userId: u.id, action: 'login.failed', ip: req.ip, meta: { reason } });
      res.status(401).json({ error: GENERIC_LOGIN_ERROR, twoFactorRequired: reason === 'bad_code' || undefined });
    };
    if (!(await verifyPassword(password, u.password_hash))) return void (await fail('bad_password'));
    if (u.totp_enabled_at) {
      if (!code) return void res.json({ twoFactorRequired: true });
      if (!(await checkSecondFactor(db, u.id, code))) return void (await fail('bad_code'));
    }
    await db.query('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = $1', [u.id]);
    const token = newToken();
    await db.query(`INSERT INTO sessions (user_id, token_hash, expires_at, ip, user_agent) VALUES ($1,$2, now() + ($3 || ' hours')::interval,$4,$5)`,
      [u.id, hashToken(token), String(o.sessionHours), req.ip ?? null, String(req.headers['user-agent'] ?? '').slice(0, 300)]);
    res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: o.secureCookie, maxAge: o.sessionHours * 3600_000, path: '/' });
    await audit(db, { userId: u.id, action: 'login.success', ip: req.ip });
    const me = await db.query('SELECT email, full_name, user_type FROM users WHERE id = $1', [u.id]);
    res.json({ user: { email: me.rows[0].email, fullName: me.rows[0].full_name, userType: me.rows[0].user_type } });
  }));

  r.post('/logout', wrap(async (req, res) => {
    const token = readCookie(req, SESSION_COOKIE);
    if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
    if (req.auth) await audit(db, { userId: req.auth.user.id, action: 'logout', ip: req.ip });
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.json({ ok: true });
  }));

  r.get('/me', requireAuth, wrap(async (req, res) => {
    const a = req.auth!;
    const t = (await db.query('SELECT totp_enabled_at FROM users WHERE id = $1', [a.user.id])).rows[0];
    res.json({ user: a.user, roles: a.roles, permissions: [...a.permissions], twoFactorEnabled: !!t.totp_enabled_at });
  }));

  r.post('/change-password', requireAuth, wrap(async (req, res) => {
    const p = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema }).safeParse(req.body);
    if (!p.success) return void res.status(400).json({ error: p.error.issues[0].message });
    const id = req.auth!.user.id;
    const row = await db.query('SELECT password_hash FROM users WHERE id = $1', [id]);
    if (!(await verifyPassword(p.data.currentPassword, row.rows[0].password_hash))) return void res.status(400).json({ error: 'Current password is incorrect.' });
    await db.query('UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2', [await hashPassword(p.data.newPassword), id]);
    await db.query('DELETE FROM sessions WHERE user_id = $1 AND id <> $2', [id, req.auth!.sessionId]);
    await audit(db, { userId: id, action: 'password.changed', ip: req.ip });
    res.json({ ok: true });
  }));

  r.post('/forgot', limiter(5, 'Too many requests. Try again later.'), wrap(async (req, res) => {
    const p = z.object({ email: z.string().trim().toLowerCase().email().max(254) }).safeParse(req.body);
    if (p.success) {
      const u = (await db.query('SELECT id, user_type FROM users WHERE email = $1 AND is_active', [p.data.email])).rows[0];
      if (u) {
        const token = newToken();
        await db.query(`INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [u.id, hashToken(token)]);
        await audit(db, { userId: u.id, action: 'password.reset_requested', ip: req.ip });
        await o.mailer.sendPasswordReset(p.data.email, `${u.user_type === 'client' ? o.portalUrl : o.adminUrl}/reset-password?token=${token}`);
      }
    }
    res.json({ ok: true, message: 'If that email has an account, a reset link has been sent.' });
  }));

  r.post('/reset', limiter(10, 'Too many requests. Try again later.'), wrap(async (req, res) => {
    const p = z.object({ token: z.string().min(20).max(200), newPassword: passwordSchema }).safeParse(req.body);
    if (!p.success) return void res.status(400).json({ error: p.error.issues[0].message });
    const t = (await db.query('UPDATE password_reset_tokens SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id', [hashToken(p.data.token)])).rows[0];
    if (!t) return void res.status(400).json({ error: 'This reset link is invalid or has expired.' });
    await db.query('UPDATE users SET password_hash = $1, failed_attempts = 0, locked_until = NULL, updated_at = now() WHERE id = $2', [await hashPassword(p.data.newPassword), t.user_id]);
    await db.query('DELETE FROM sessions WHERE user_id = $1', [t.user_id]);
    await audit(db, { userId: t.user_id, action: 'password.reset_completed', ip: req.ip });
    res.json({ ok: true });
  }));
  return r;
}
