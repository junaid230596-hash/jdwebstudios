import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { Db } from './db.js';

export const SERVICES = [
  'Business website', 'Landing page', 'E-commerce website', 'Website redesign',
  'Website maintenance', 'AI chatbot or automation', 'SEO and marketing', 'Custom web application', 'Other',
] as const;

export const leadSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email().max(254),
  phone: z.string().trim().regex(/^[0-9+()\-\s]{7,20}$/, 'Invalid phone').optional().or(z.literal('').transform(() => undefined)),
  service: z.enum(SERVICES),
  message: z.string().trim().min(10).max(2000),
  source: z.string().trim().max(60).regex(/^[a-z0-9_\-/]+$/i).optional(),
  consent: z.literal(true),
  website: z.string().max(0).optional(), // honeypot: real people leave it empty
});
export type LeadInput = z.infer<typeof leadSchema>;

export interface LeadRepository { create(lead: LeadInput): Promise<{ id: number }>; }

export class PgLeadRepository implements LeadRepository {
  constructor(private db: Db) {}
  async create(l: LeadInput) {
    const r = await this.db.query(
      `INSERT INTO leads (name,email,phone,service_interest,message,source,consent,stage_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,(SELECT id FROM pipeline_stages WHERE key = 'new_lead')) RETURNING id`,
      [l.name, l.email, l.phone ?? null, l.service, l.message, l.source ?? 'website', l.consent],
    );
    return { id: Number(r.rows[0].id) };
  }
}

export function leadsRouter(repo: LeadRepository | null, limit = 5) {
  const router = Router();
  router.use(rateLimit({ windowMs: 10 * 60_000, limit, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Too many requests. Please try again in a few minutes.' } }));
  router.post('/', async (req, res, next) => {
    const parsed = leadSchema.safeParse(req.body);
    if (!parsed.success) {
      // Honeypot filled: pretend success so bots learn nothing.
      if (typeof req.body?.website === 'string' && req.body.website.length > 0) return res.status(201).json({ ok: true });
      const fields = Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0] ?? 'form'), 'Please check this field']));
      return res.status(400).json({ error: 'Please check the highlighted fields.', fields });
    }
    if (!repo) return res.status(503).json({ error: 'Enquiries are temporarily unavailable. Please try again later.' });
    try { await repo.create(parsed.data); res.status(201).json({ ok: true }); } catch (e) { next(e); }
  });
  return router;
}
