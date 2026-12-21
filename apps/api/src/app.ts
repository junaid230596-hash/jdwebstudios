import { publicMediaRouter } from './admin/media.js';
import { publicSiteItemsRouter } from './admin/siteitems.js';
import { publicBlogRouter } from './admin/blog.js';
import { publicSiteContentRouter } from './admin/sitecontent.js';
import { aiRouter } from './ai.js';
import { publicTestimonialsRouter } from './admin/testimonials.js';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { config, listOf } from './config.js';
import { leadsRouter, type LeadRepository } from './leads.js';
import type { Db } from './db.js';
import type { Mailer } from './mailer.js';
import { disabledMailer } from './mailer.js';
import { authRouter } from './auth/routes.js';
import { adminRouter } from './admin/routes.js';
import { requireAllowedOrigin } from './auth/middleware.js';
import { integrationsRouter, publicProductsRouter } from './admin/products.js';
import { portalRouter } from './portal/routes.js';
import { lmIntakeRouter } from './lmintake.js';

export interface AppDeps {
  leadRepo?: LeadRepository | null; leadLimit?: number;
  db?: Db | null; mailer?: Mailer; loginLimit?: number; secureCookie?: boolean; integrationLimit?: number; intakeLimit?: number; lmDeliver?: import('./lm/webhooks.js').DeliverDeps; ticketLimit?: number; accessLog?: boolean; globalLimit?: number;
}

export function createApp(deps: AppDeps = {}) {
  const app = express();
  const origins = listOf(config.CORS_ORIGINS); const publicOrigins = listOf(config.PUBLIC_ORIGINS);
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  if (deps.accessLog) app.use((req, res, next) => { // one line per request: no query string, no body, no cookies
    const t = Date.now(); res.on('finish', () => console.log(JSON.stringify({ t: new Date().toISOString(), m: req.method, p: req.originalUrl.split('?')[0], s: res.statusCode, ms: Date.now() - t, ip: req.ip }))); next();
  });
  // Route-aware CORS: the public website may only use the public endpoints, and never with cookies.
  app.use(cors((req, cb) => {
    // Client websites call the intake endpoint from their own origin; the handler checks that origin against the key's allowed list. Never with cookies.
    if (req.url?.startsWith('/api/lm/intake')) return cb(null, { origin: true, credentials: false, methods: ['POST', 'OPTIONS'], allowedHeaders: ['Content-Type', 'Authorization'] });
    const isPublic = req.url?.startsWith('/api/leads') || req.url?.startsWith('/api/public');
    cb(null, isPublic ? { origin: [...publicOrigins, ...origins], credentials: false } : { origin: origins, credentials: true });
  }));
  app.use(express.json({ limit: '100kb' }));
  app.use('/api', rateLimit({ windowMs: 60_000, limit: deps.globalLimit ?? config.RATE_LIMIT_PER_MINUTE, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please wait a minute and try again.' } }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'jd-web-studios-api', time: new Date().toISOString() });
  });
  // Readiness: can we reach the database? Reveals nothing beyond ok / unavailable.
  app.get('/api/health/db', async (_req, res) => {
    try { if (!deps.db) throw new Error('no db'); await deps.db.query('SELECT 1'); res.json({ status: 'ok' }); }
    catch { res.status(503).json({ status: 'unavailable' }); }
  });

  app.use('/api/leads', leadsRouter(deps.leadRepo ?? null, deps.leadLimit));

  app.use(['/api/auth', '/api/admin', '/api/portal'], requireAllowedOrigin(origins));
  if (deps.db) {
    app.use('/api/auth', authRouter({ db: deps.db, mailer: deps.mailer ?? disabledMailer, adminUrl: config.ADMIN_URL, portalUrl: config.PORTAL_URL,
      secureCookie: deps.secureCookie ?? config.NODE_ENV === 'production', sessionHours: config.SESSION_HOURS, loginLimit: deps.loginLimit ?? 10 }));
    app.use('/api/admin', adminRouter(deps.db, deps.lmDeliver));
    app.use('/api/portal', portalRouter(deps.db, { ticketLimit: deps.ticketLimit ?? 30 }));
    app.use('/api/public', publicProductsRouter(deps.db));
    app.use('/api/public', publicTestimonialsRouter(deps.db));
    app.use('/api/public', publicSiteContentRouter(deps.db));
    app.use('/api/public', publicBlogRouter(deps.db));
    app.use('/api/public', publicSiteItemsRouter(deps.db));
    app.use('/api/public', publicMediaRouter(deps.db));
    app.use('/api/ai', aiRouter(deps.db));
    app.use('/api/lm', lmIntakeRouter(deps.db, deps.intakeLimit));
    app.use('/api/integrations', integrationsRouter(deps.db, deps.integrationLimit));
  } else {
    app.use(['/api/auth', '/api/admin', '/api/portal'], (_req, res) => res.status(503).json({ error: 'Database not configured.' }));
  }

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });
  return app;
}
