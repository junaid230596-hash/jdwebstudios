import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { activeInternalUser, bad, dateStr, emptyToUndef, idSchema, optText, reqDate, TODAY_IST } from './common.js';
import { parseMoney, rupees } from './money.js';

const CHANNELS = ['organic_social', 'paid_social', 'search_ads', 'seo', 'email', 'referral', 'events', 'content', 'other'] as const;
const STATUSES = ['planned', 'active', 'paused', 'completed', 'cancelled'] as const;
const CONTENT_CHANNELS = ['instagram', 'linkedin', 'facebook', 'x', 'youtube', 'blog', 'email', 'website', 'other'] as const;
const CONTENT_STATUS = ['idea', 'drafting', 'ready', 'published', 'cancelled'] as const;
const RESERVED_SOURCES = ['website', 'manual', 'direct'];
const nullable = <T extends z.ZodTypeAny>(s: T) => z.preprocess((v) => (v === '' ? null : v), s.nullable());
const trackingSource = z.preprocess((v) => (v === '' ? null : typeof v === 'string' ? v.trim().toLowerCase() : v),
  z.string().regex(/^[a-z0-9_/-]{2,60}$/, 'Use 2 to 60 letters, numbers, - _ or /.').refine((s) => !RESERVED_SOURCES.includes(s), 'That name is used for ordinary website enquiries. Choose a campaign-specific name.').nullable());
const money = z.preprocess((v) => (v === '' ? null : v), z.union([z.string(), z.number()]).nullable()).transform((v, ctx) => {
  if (v == null) return null; const p = parseMoney(v); if (p == null || p > 10_000_000_000) { ctx.addIssue({ code: 'custom', message: 'Enter an amount like 5000 or 5000.50.' }); return z.NEVER; } return p;
});
const campaign = z.object({
  name: z.string().trim().min(2).max(120), businessUnitId: z.preprocess(emptyToUndef, idSchema.nullish()), channel: z.enum(CHANNELS), status: z.enum(STATUSES).default('planned'),
  startDate: dateStr, endDate: dateStr, budget: money.optional(), trackingSource: trackingSource.optional(), notes: optText(1000),
}).refine((d) => !d.startDate || !d.endDate || d.endDate >= d.startDate, { message: 'The end date must not be before the start date.', path: ['endDate'] });
const campaignPatch = z.object({
  name: z.string().trim().min(2).max(120), businessUnitId: nullable(idSchema), channel: z.enum(CHANNELS), status: z.enum(STATUSES), startDate: nullable(reqDate), endDate: nullable(reqDate),
  budget: money, trackingSource: trackingSource, notes: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(1000).nullable()),
}).partial().strict();
const content = z.object({ title: z.string().trim().min(2).max(150), channel: z.enum(CONTENT_CHANNELS), plannedDate: reqDate, status: z.enum(CONTENT_STATUS).default('idea'),
  campaignId: z.preprocess(emptyToUndef, idSchema.nullish()), ownerId: z.preprocess(emptyToUndef, z.string().uuid().nullish()),
  url: z.preprocess(emptyToUndef, z.string().trim().max(300).regex(/^https?:\/\//i, 'Start with https://').nullish()), notes: optText(1000) });
const contentPatch = z.object({ title: z.string().trim().min(2).max(150), channel: z.enum(CONTENT_CHANNELS), plannedDate: reqDate, status: z.enum(CONTENT_STATUS),
  campaignId: nullable(idSchema), ownerId: nullable(z.string().uuid()), url: nullable(z.string().trim().max(300).regex(/^https?:\/\//i, 'Start with https://')), notes: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(1000).nullable()) }).partial().strict();
const seo = z.object({ keyword: z.string().trim().min(2).max(120), pageUrl: z.preprocess(emptyToUndef, z.string().trim().max(300).regex(/^https?:\/\//i, 'Start with https://').nullish()),
  position: z.coerce.number().min(1).max(1000), recordedOn: reqDate, note: optText(300) });

export function marketingRouter(db: Db) {
  const r = Router();
  const uid = (req: Request) => req.auth!.user.id;
  const sees$ = (req: Request) => req.auth!.permissions.has('finance.read');
  const unitOk = async (id?: number | null) => !id || (await db.query(`SELECT 1 FROM business_units WHERE id = $1 AND status <> 'retired'`, [id])).rows.length > 0;
  const campOk = async (id?: number | null) => !id || (await db.query('SELECT 1 FROM marketing_campaigns WHERE id = $1', [id])).rows.length > 0;
  const sourceTaken = async (s: string | null | undefined, exceptId?: number) => !!s && (await db.query('SELECT 1 FROM marketing_campaigns WHERE tracking_source = $1 AND id <> $2', [s, exceptId ?? 0])).rows.length > 0;

  // Performance is counted from real rows. A campaign with no tracking source has no lead numbers (shown as null, never as 0 invented).
  const PERF = `SELECT c.*, bu.name AS business_unit_name,
      CASE WHEN c.tracking_source IS NULL THEN NULL ELSE (SELECT count(*)::int FROM leads l WHERE lower(l.source) = c.tracking_source
        AND l.created_at >= COALESCE(c.start_date, '2000-01-01')::timestamp AT TIME ZONE 'Asia/Kolkata'
        AND l.created_at < (COALESCE(c.end_date, ${TODAY_IST}) + 1)::timestamp AT TIME ZONE 'Asia/Kolkata') END AS leads,
      CASE WHEN c.tracking_source IS NULL THEN NULL ELSE (SELECT count(*)::int FROM leads l JOIN pipeline_stages ps ON ps.id = l.stage_id AND ps.is_won WHERE lower(l.source) = c.tracking_source
        AND l.created_at >= COALESCE(c.start_date, '2000-01-01')::timestamp AT TIME ZONE 'Asia/Kolkata'
        AND l.created_at < (COALESCE(c.end_date, ${TODAY_IST}) + 1)::timestamp AT TIME ZONE 'Asia/Kolkata') END AS won,
      (SELECT COALESCE(sum(e.amount_paise),0) FROM expenses e WHERE e.campaign_id = c.id AND e.voided_at IS NULL) AS spend_paise
    FROM marketing_campaigns c LEFT JOIN business_units bu ON bu.id = c.business_unit_id`;
  const out = (c: any, showMoney: boolean) => ({
    id: Number(c.id), name: c.name, businessUnitId: c.business_unit_id == null ? null : Number(c.business_unit_id), businessUnitName: c.business_unit_name, channel: c.channel, status: c.status,
    startDate: c.start_date ? new Date(c.start_date).toISOString().slice(0, 10) : null, endDate: c.end_date ? new Date(c.end_date).toISOString().slice(0, 10) : null,
    trackingSource: c.tracking_source, notes: c.notes, leads: c.leads, won: c.won,
    ...(showMoney ? { budget: rupees(c.budget_paise), spend: rupees(c.spend_paise), costPerLead: c.leads ? Math.round(Number(c.spend_paise) / c.leads) / 100 : null } : {}),
  });

  r.get('/marketing/campaigns', requirePermission('marketing.read'), wrap(async (req, res) => {
    const s = z.enum(STATUSES).optional().safeParse(req.query.status || undefined); if (!s.success) return void res.status(400).json({ error: 'Unknown status.' });
    const rows = (await db.query(`${PERF} ${s.data ? 'WHERE c.status = $1' : ''} ORDER BY c.status = 'active' DESC, c.start_date DESC NULLS LAST, c.id DESC LIMIT 200`, s.data ? [s.data] : [])).rows;
    res.json({ campaigns: rows.map((c) => out(c, sees$(req))), note: 'Lead numbers count website enquiries whose source equals the campaign\'s tracking source. Nothing is imported from ad platforms.' });
  }));

  r.get('/marketing/campaigns/:id', requirePermission('marketing.read'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Campaign not found.' });
    const c = (await db.query(`${PERF} WHERE c.id = $1`, [i.data])).rows[0]; if (!c) return void res.status(404).json({ error: 'Campaign not found.' });
    const exp = sees$(req) ? (await db.query(`SELECT id, to_char(expense_date,'YYYY-MM-DD') AS expense_date, amount_paise, vendor, description FROM expenses WHERE campaign_id = $1 AND voided_at IS NULL ORDER BY expense_date DESC`, [i.data])).rows : null;
    res.json({ campaign: out(c, sees$(req)), expenses: exp && exp.map((e) => ({ id: Number(e.id), date: e.expense_date, amount: rupees(e.amount_paise), vendor: e.vendor, description: e.description })) });
  }));

  r.post('/marketing/campaigns', requirePermission('marketing.manage'), wrap(async (req, res) => {
    const p = campaign.safeParse(req.body); if (!p.success) return void bad(res, p.error); const d = p.data;
    if (!(await unitOk(d.businessUnitId))) return void res.status(400).json({ error: 'Choose an existing business unit.' });
    if (await sourceTaken(d.trackingSource)) return void res.status(409).json({ error: 'Another campaign already uses this tracking source.' });
    const c = await db.query(`INSERT INTO marketing_campaigns (name, business_unit_id, channel, status, start_date, end_date, budget_paise, tracking_source, notes, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [d.name, d.businessUnitId ?? null, d.channel, d.status, d.startDate ?? null, d.endDate ?? null, d.budget ?? null, d.trackingSource ?? null, d.notes ?? null, uid(req)]);
    await audit(db, { userId: uid(req), action: 'marketing.campaign_created', entity: 'campaign', entityId: String(c.rows[0].id), ip: req.ip });
    res.status(201).json({ id: Number(c.rows[0].id) });
  }));

  r.patch('/marketing/campaigns/:id', requirePermission('marketing.manage'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = campaignPatch.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Campaign not found.' }); if (!p.success) return void bad(res, p.error); const d = p.data as Record<string, any>; const keys = Object.keys(d);
    if (!keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    if ('businessUnitId' in d && !(await unitOk(d.businessUnitId))) return void res.status(400).json({ error: 'Choose an existing business unit.' });
    if ('trackingSource' in d && (await sourceTaken(d.trackingSource, i.data))) return void res.status(409).json({ error: 'Another campaign already uses this tracking source.' });
    const cur = (await db.query('SELECT start_date, end_date FROM marketing_campaigns WHERE id = $1', [i.data])).rows[0]; if (!cur) return void res.status(404).json({ error: 'Campaign not found.' });
    const iso = (v: any) => (v ? new Date(v).toISOString().slice(0, 10) : null); const s = 'startDate' in d ? d.startDate : iso(cur.start_date); const e = 'endDate' in d ? d.endDate : iso(cur.end_date);
    if (s && e && e < s) return void res.status(400).json({ error: 'The end date must not be before the start date.' });
    const map: Record<string, string> = { name: 'name', businessUnitId: 'business_unit_id', channel: 'channel', status: 'status', startDate: 'start_date', endDate: 'end_date', budget: 'budget_paise', trackingSource: 'tracking_source', notes: 'notes' };
    await db.query(`UPDATE marketing_campaigns SET ${keys.map((k, n) => `${map[k]} = $${n + 2}`).join(', ')}, updated_at = now() WHERE id = $1`, [i.data, ...keys.map((k) => d[k] ?? null)]);
    await audit(db, { userId: uid(req), action: 'marketing.campaign_updated', entity: 'campaign', entityId: String(i.data), ip: req.ip, meta: { fields: keys } });
    res.json({ ok: true });
  }));

  // Link (or unlink) an existing, real expense to a campaign. Needs both permissions, because it reads and changes finance records.
  r.put('/marketing/expenses/:id/campaign', requirePermission('marketing.manage'), requirePermission('finance.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const b = z.object({ campaignId: z.preprocess((v) => (v === '' ? null : v), idSchema.nullable()) }).safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Expense not found.' }); if (!b.success) return void res.status(400).json({ error: 'Choose a campaign or none.' });
    if (!(await campOk(b.data.campaignId))) return void res.status(400).json({ error: 'Campaign not found.' });
    const u = await db.query('UPDATE expenses SET campaign_id = $2, updated_at = now() WHERE id = $1 AND voided_at IS NULL RETURNING id', [i.data, b.data.campaignId]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Expense not found.' });
    await audit(db, { userId: uid(req), action: 'marketing.expense_linked', entity: 'expense', entityId: String(i.data), ip: req.ip, meta: { campaignId: b.data.campaignId } });
    res.json({ ok: true });
  }));
  // Marketing-category expenses that are not yet linked, so the founder can attach them.
  r.get('/marketing/unlinked-expenses', requirePermission('marketing.manage'), requirePermission('finance.read'), wrap(async (_req, res) => {
    const q = await db.query(`SELECT id, to_char(expense_date,'YYYY-MM-DD') AS d, amount_paise, vendor, description FROM expenses WHERE category = 'marketing' AND campaign_id IS NULL AND voided_at IS NULL ORDER BY expense_date DESC LIMIT 100`);
    res.json({ expenses: q.rows.map((e) => ({ id: Number(e.id), date: e.d, amount: rupees(e.amount_paise), vendor: e.vendor, description: e.description })) });
  }));

  // Lead sources over a period, from real lead rows. Dates are Indian days; default is this month.
  r.get('/marketing/acquisition', requirePermission('marketing.read'), wrap(async (req, res) => {
    const f = z.object({ from: reqDate.optional(), to: reqDate.optional() }).safeParse(req.query); if (!f.success) return void res.status(400).json({ error: 'Dates must look like 2026-11-27.' });
    const from = f.data.from ?? (await db.query(`SELECT to_char(date_trunc('month', ${TODAY_IST}), 'YYYY-MM-DD') AS d`)).rows[0].d; const to = f.data.to ?? (await db.query(`SELECT to_char(${TODAY_IST}, 'YYYY-MM-DD') AS d`)).rows[0].d;
    if (to < from) return void res.status(400).json({ error: 'The end date must not be before the start date.' });
    const rows = (await db.query(`SELECT lower(l.source) AS source, count(*)::int AS leads, count(*) FILTER (WHERE ps.is_won)::int AS won, mc.name AS campaign
      FROM leads l LEFT JOIN pipeline_stages ps ON ps.id = l.stage_id LEFT JOIN marketing_campaigns mc ON mc.tracking_source = lower(l.source)
      WHERE l.created_at >= ($1::date)::timestamp AT TIME ZONE 'Asia/Kolkata' AND l.created_at < (($2::date + 1))::timestamp AT TIME ZONE 'Asia/Kolkata'
      GROUP BY lower(l.source), mc.name ORDER BY count(*) DESC LIMIT 100`, [from, to])).rows;
    res.json({ from, to, total: rows.reduce((a, x) => a + x.leads, 0), sources: rows, note: 'Only enquiries recorded in JD Central. Blinxot sign-ups are counted in Blinxot.' });
  }));

  // ---- content calendar: plans only; nothing is ever posted automatically ----
  r.get('/marketing/content', requirePermission('marketing.read'), wrap(async (req, res) => {
    const f = z.object({ from: reqDate.optional(), to: reqDate.optional(), status: z.enum(CONTENT_STATUS).optional() }).safeParse(Object.fromEntries(Object.entries(req.query).filter(([, v]) => v !== '')));
    if (!f.success) return void bad(res, f.error); const params: unknown[] = []; const where: string[] = [];
    if (f.data.from) { params.push(f.data.from); where.push(`m.planned_date >= $${params.length}`); } if (f.data.to) { params.push(f.data.to); where.push(`m.planned_date <= $${params.length}`); } if (f.data.status) { params.push(f.data.status); where.push(`m.status = $${params.length}`); }
    const rows = (await db.query(`SELECT m.id, m.title, m.channel, to_char(m.planned_date,'YYYY-MM-DD') AS planned_date, m.status, m.campaign_id, c.name AS campaign_name, m.owner_id, u.full_name AS owner_name, m.url, m.notes
      FROM marketing_content m LEFT JOIN marketing_campaigns c ON c.id = m.campaign_id LEFT JOIN users u ON u.id = m.owner_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY m.planned_date, m.id LIMIT 300`, params)).rows;
    res.json({ items: rows.map((m) => ({ id: Number(m.id), title: m.title, channel: m.channel, plannedDate: m.planned_date, status: m.status, campaignId: m.campaign_id == null ? null : Number(m.campaign_id), campaignName: m.campaign_name, ownerId: m.owner_id, ownerName: m.owner_name, url: m.url, notes: m.notes })),
      note: 'This is a planning calendar. Nothing is posted or scheduled on any platform from here.' });
  }));
  r.post('/marketing/content', requirePermission('marketing.manage'), wrap(async (req, res) => {
    const p = content.safeParse(req.body); if (!p.success) return void bad(res, p.error); const d = p.data;
    if (!(await campOk(d.campaignId))) return void res.status(400).json({ error: 'Campaign not found.' }); if (!(await activeInternalUser(db, d.ownerId))) return void res.status(400).json({ error: 'Choose an active team member.' });
    const c = await db.query(`INSERT INTO marketing_content (title, channel, planned_date, status, campaign_id, owner_id, url, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [d.title, d.channel, d.plannedDate, d.status, d.campaignId ?? null, d.ownerId ?? null, d.url ?? null, d.notes ?? null]);
    await audit(db, { userId: uid(req), action: 'marketing.content_created', entity: 'content', entityId: String(c.rows[0].id), ip: req.ip }); res.status(201).json({ id: Number(c.rows[0].id) });
  }));
  r.patch('/marketing/content/:id', requirePermission('marketing.manage'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = contentPatch.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Item not found.' }); if (!p.success) return void bad(res, p.error); const d = p.data as Record<string, any>; const keys = Object.keys(d);
    if (!keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    if ('campaignId' in d && !(await campOk(d.campaignId))) return void res.status(400).json({ error: 'Campaign not found.' }); if ('ownerId' in d && !(await activeInternalUser(db, d.ownerId))) return void res.status(400).json({ error: 'Choose an active team member.' });
    const map: Record<string, string> = { title: 'title', channel: 'channel', plannedDate: 'planned_date', status: 'status', campaignId: 'campaign_id', ownerId: 'owner_id', url: 'url', notes: 'notes' };
    const u = await db.query(`UPDATE marketing_content SET ${keys.map((k, n) => `${map[k]} = $${n + 2}`).join(', ')}, updated_at = now() WHERE id = $1 RETURNING id`, [i.data, ...keys.map((k) => d[k] ?? null)]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Item not found.' });
    await audit(db, { userId: uid(req), action: 'marketing.content_updated', entity: 'content', entityId: String(i.data), ip: req.ip, meta: { fields: keys } }); res.json({ ok: true });
  }));

  // ---- SEO: positions typed in by hand (for example from Google Search Console). No search engine is connected. ----
  r.get('/marketing/seo', requirePermission('marketing.read'), wrap(async (_req, res) => {
    const rows = (await db.query(`SELECT e.id, e.keyword, e.page_url, e.position::float8 AS position, to_char(e.recorded_on,'YYYY-MM-DD') AS recorded_on, e.note,
        (SELECT p.position::float8 FROM marketing_seo_entries p WHERE lower(p.keyword) = lower(e.keyword) AND (p.recorded_on, p.id) < (e.recorded_on, e.id) ORDER BY p.recorded_on DESC, p.id DESC LIMIT 1) AS previous
      FROM marketing_seo_entries e ORDER BY e.recorded_on DESC, e.id DESC LIMIT 200`)).rows;
    res.json({ entries: rows.map((e) => ({ id: Number(e.id), keyword: e.keyword, pageUrl: e.page_url, position: e.position, previous: e.previous, recordedOn: e.recorded_on, note: e.note })), note: 'Entered by hand. No search engine is connected.' });
  }));
  r.post('/marketing/seo', requirePermission('marketing.manage'), wrap(async (req, res) => {
    const p = seo.safeParse(req.body); if (!p.success) return void bad(res, p.error); const d = p.data;
    if (d.recordedOn > (await db.query(`SELECT to_char(${TODAY_IST},'YYYY-MM-DD') AS d`)).rows[0].d) return void res.status(400).json({ error: 'The date cannot be in the future.' });
    const c = await db.query('INSERT INTO marketing_seo_entries (keyword, page_url, position, recorded_on, note, recorded_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [d.keyword, d.pageUrl ?? null, d.position, d.recordedOn, d.note ?? null, uid(req)]);
    await audit(db, { userId: uid(req), action: 'marketing.seo_recorded', entity: 'seo_entry', entityId: String(c.rows[0].id), ip: req.ip }); res.status(201).json({ id: Number(c.rows[0].id) });
  }));
  r.delete('/marketing/seo/:id', requirePermission('marketing.manage'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Entry not found.' });
    const d = await db.query('DELETE FROM marketing_seo_entries WHERE id = $1 RETURNING id', [i.data]); if (!d.rows.length) return void res.status(404).json({ error: 'Entry not found.' });
    await audit(db, { userId: uid(req), action: 'marketing.seo_deleted', entity: 'seo_entry', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));
  return r;
}
