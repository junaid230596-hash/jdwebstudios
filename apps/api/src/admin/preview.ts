import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { Router } from 'express';
import { requirePermission, wrap } from '../auth/middleware.js';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { config } from '../config.js';

/** True only when the request carries the secret preview token. The public feeds then include unpublished drafts. */
export function isPreview(req: Request): boolean {
  const t = config.SITE_PREVIEW_TOKEN; const given = typeof req.query.preview === 'string' ? req.query.preview : '';
  if (!t || !given || given.length !== t.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(t));
}

export function previewRouter(db: Db) {
  const r = Router(); const manage = requirePermission('content.manage');
  r.get('/site/preview', manage, wrap(async (_req, res) => { res.json({ configured: !!(config.SITE_PREVIEW_TOKEN && config.SITE_PREVIEW_DEPLOY_HOOK_URL), url: config.SITE_PREVIEW_URL ?? '' }); }));
  r.post('/site/preview/rebuild', manage, wrap(async (req, res) => {
    const hook = config.SITE_PREVIEW_DEPLOY_HOOK_URL; if (!hook || !config.SITE_PREVIEW_TOKEN) return void res.status(409).json({ error: 'The preview site is not set up. See the deployment guide.' });
    let ok = false; try { ok = (await fetch(hook, { method: 'POST', signal: AbortSignal.timeout(10_000) })).ok; } catch { ok = false; }
    await audit(db, { userId: req.auth!.user.id, action: 'site.preview_rebuild', ip: req.ip });
    res.status(ok ? 200 : 502).json(ok ? { ok: true } : { error: 'The preview rebuild could not be started.' });
  }));
  return r;
}
