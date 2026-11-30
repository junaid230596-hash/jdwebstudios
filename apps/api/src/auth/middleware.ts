import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Db } from '../db.js';
import { hashToken } from './password.js';

export const SESSION_COOKIE = 'jdws_session';

export interface AuthContext {
  sessionId: string;
  user: { id: string; email: string; fullName: string; userType: 'internal' | 'client' };
  roles: string[];
  permissions: Set<string>;
}
declare global { namespace Express { interface Request { auth?: AuthContext } } }

export const wrap = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { fn(req, res, next).catch(next); };

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

export function loadSession(db: Db): RequestHandler {
  return wrap(async (req, _res, next) => {
    const token = readCookie(req, SESSION_COOKIE);
    if (token) {
      const s = await db.query(
        `SELECT s.id AS sid, u.id, u.email, u.full_name, u.user_type FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now() AND u.is_active`, [hashToken(token)]);
      if (s.rows[0]) {
        const u = s.rows[0];
        const roles = await db.query('SELECT r.key FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1', [u.id]);
        const perms = await db.query(
          `SELECT DISTINCT p.key FROM user_roles ur JOIN role_permissions rp ON rp.role_id = ur.role_id
           JOIN permissions p ON p.id = rp.permission_id WHERE ur.user_id = $1`, [u.id]);
        req.auth = { sessionId: u.sid, user: { id: u.id, email: u.email, fullName: u.full_name, userType: u.user_type },
          roles: roles.rows.map((r) => r.key), permissions: new Set(perms.rows.map((r) => r.key)) };
      }
    }
    next();
  });
}

export const requireAuth: RequestHandler = (req, res, next) =>
  req.auth ? next() : void res.status(401).json({ error: 'Please sign in.' });

export const requireInternal: RequestHandler = (req, res, next) => {
  if (!req.auth) return void res.status(401).json({ error: 'Please sign in.' });
  if (req.auth.user.userType !== 'internal') return void res.status(403).json({ error: 'You do not have access to this area.' });
  next();
};

export const requirePermission = (key: string): RequestHandler => (req, res, next) => {
  if (!req.auth) return void res.status(401).json({ error: 'Please sign in.' });
  if (req.auth.user.userType !== 'internal' || !req.auth.permissions.has(key))
    return void res.status(403).json({ error: 'You do not have permission to do this.' });
  next();
};

/** CSRF defence: state-changing requests must come from an allowed browser origin (cookies are also SameSite=Strict). */
export const requireAllowedOrigin = (allowed: string[]): RequestHandler => (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin || !allowed.includes(origin)) return void res.status(403).json({ error: 'Request origin not allowed.' });
  next();
};
