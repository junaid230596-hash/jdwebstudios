import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { SERVICES } from '../leads.js';
import { divisionOk } from './departments.js';

const TODAY_IST = `(now() AT TIME ZONE 'Asia/Kolkata')::date`;
const NOTE_TYPES = ['note', 'call', 'email', 'whatsapp', 'meeting'] as const;

const emptyToUndef = (v: unknown) => (v === '' ? undefined : v);
const optText = (max: number) => z.preprocess(emptyToUndef, z.string().trim().max(max).nullish());
const phone = z.preprocess(emptyToUndef, z.string().trim().regex(/^[0-9+()\-\s]{7,20}$/, 'Invalid phone').nullish());
const email = z.preprocess(emptyToUndef, z.string().trim().toLowerCase().email().max(254).nullish());
const date = z.preprocess(emptyToUndef, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine((d) => !Number.isNaN(Date.parse(d)), 'Invalid date').nullish());
const money = z.preprocess(emptyToUndef, z.coerce.number().min(0).max(1_000_000_000).multipleOf(0.01).nullish());
const id = z.coerce.number().int().positive().max(2_000_000_000);

const leadFields = {
  name: z.string().trim().min(2).max(100), email, phone, company: optText(150),
  service: z.enum(SERVICES), message: z.string().trim().max(2000),
  estimatedValue: money, nextFollowUp: date, assignedTo: z.preprocess(emptyToUndef, z.string().uuid().nullish()), divisionId: z.preprocess(emptyToUndef, id.nullish()),
};
const createLead = z.object({ ...leadFields, message: leadFields.message.default(''), source: z.string().trim().max(60).regex(/^[a-z0-9_\-/ ]+$/i).default('manual') })
  .refine((d) => d.email || d.phone, { message: 'Enter an email or a phone number.', path: ['email'] });
const patchLead = z.object(leadFields).partial().strict();
const clientFields = { name: z.string().trim().min(2).max(150), company: optText(150), email, phone, status: z.enum(['active', 'inactive']), notes: optText(2000) };
const createClient = z.object({ ...clientFields, status: clientFields.status.default('active') });
const patchClient = z.object(clientFields).partial().strict();
const noteBody = z.object({ type: z.enum(NOTE_TYPES).default('note'), body: z.string().trim().min(1).max(2000) });

const LEAD_SELECT = `SELECT l.id, l.name, l.email, l.phone, l.company, l.service_interest, l.message, l.source, l.estimated_value,
  to_char(l.next_follow_up,'YYYY-MM-DD') AS next_follow_up, l.assigned_to, u.full_name AS assigned_name, l.archived_at, l.converted_client_id,
  l.created_at, l.updated_at, s.key AS stage_key, s.name AS stage_name, s.is_won, s.is_lost, l.division_id, dv.name AS division_name
  FROM leads l JOIN pipeline_stages s ON s.id = l.stage_id LEFT JOIN users u ON u.id = l.assigned_to LEFT JOIN divisions dv ON dv.id = l.division_id`;

const leadOut = (r: any) => ({
  id: Number(r.id), name: r.name, email: r.email, phone: r.phone, company: r.company, service: r.service_interest, message: r.message,
  source: r.source, estimatedValue: r.estimated_value == null ? null : Number(r.estimated_value), nextFollowUp: r.next_follow_up,
  assignedTo: r.assigned_to, assignedName: r.assigned_name, divisionId: r.division_id, divisionName: r.division_name, archivedAt: r.archived_at, convertedClientId: r.converted_client_id == null ? null : Number(r.converted_client_id),
  createdAt: r.created_at, updatedAt: r.updated_at, stage: { key: r.stage_key, name: r.stage_name, isWon: r.is_won, isLost: r.is_lost },
});
const clientOut = (r: any) => ({
  id: Number(r.id), name: r.name, company: r.company, email: r.email, phone: r.phone, status: r.status, notes: r.notes,
  sourceLeadId: r.source_lead_id == null ? null : Number(r.source_lead_id), archivedAt: r.archived_at, createdAt: r.created_at, updatedAt: r.updated_at,
});

const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

function leadFilter(q: Request['query']) {
  const where: string[] = []; const params: unknown[] = [];
  const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
  if (q.archived === '1') where.push('l.archived_at IS NOT NULL'); else where.push('l.archived_at IS NULL');
  if (typeof q.stage === 'string' && q.stage) add('s.key = ?', q.stage);
  if (typeof q.assignedTo === 'string' && /^[0-9a-f-]{36}$/i.test(q.assignedTo)) add('l.assigned_to = ?', q.assignedTo);
  if (q.followUp === 'due') where.push(`l.next_follow_up <= ${TODAY_IST} AND NOT s.is_won AND NOT s.is_lost`);
  if (q.followUp === 'upcoming') where.push(`l.next_follow_up > ${TODAY_IST} AND NOT s.is_won AND NOT s.is_lost`);
  if (typeof q.search === 'string' && q.search.trim()) {
    params.push(`%${likeEscape(q.search.trim().slice(0, 100))}%`);
    const n = `$${params.length}`;
    where.push(`(l.name ILIKE ${n} OR l.email ILIKE ${n} OR l.phone ILIKE ${n} OR l.company ILIKE ${n})`);
  }
  return { sql: `WHERE ${where.join(' AND ')}`, params };
}

const csvCell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stop spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function crmRouter(db: Db) {
  const r = Router();
  const uid = (req: Request) => req.auth!.user.id;
  const bad = (res: Response, e: z.ZodError) => res.status(400).json({ error: e.issues[0].message, fields: Object.fromEntries(e.issues.map((i) => [String(i.path[0] ?? 'form'), i.message])) });

  async function assigneeOk(userId: string | null | undefined) {
    if (!userId) return true;
    return (await db.query(`SELECT 1 FROM users WHERE id = $1 AND is_active AND user_type = 'internal'`, [userId])).rows.length > 0;
  }
  async function getLead(leadId: number) { const q = await db.query(`${LEAD_SELECT} WHERE l.id = $1`, [leadId]); return q.rows[0]; }

  // ---------- dashboard & pipeline ----------
  r.get('/dashboard', requirePermission('leads.read'), wrap(async (req, res) => {
    const open = `NOT s.is_won AND NOT s.is_lost`;
    const totals = (await db.query(`SELECT
        count(*) FILTER (WHERE l.created_at >= now() - interval '30 days')::int AS new_leads_30d,
        count(*) FILTER (WHERE l.next_follow_up <= ${TODAY_IST} AND ${open})::int AS follow_ups_due,
        count(*) FILTER (WHERE ${open})::int AS open_leads,
        COALESCE(sum(l.estimated_value) FILTER (WHERE ${open}), 0) AS open_value,
        count(*) FILTER (WHERE s.is_won)::int AS won, count(*) FILTER (WHERE s.is_lost)::int AS lost
      FROM leads l JOIN pipeline_stages s ON s.id = l.stage_id WHERE l.archived_at IS NULL`)).rows[0];
    const stages = (await db.query(`SELECT s.key, s.name, s.position, s.is_won, s.is_lost, count(l.id)::int AS count, COALESCE(sum(l.estimated_value),0) AS value
      FROM pipeline_stages s LEFT JOIN leads l ON l.stage_id = s.id AND l.archived_at IS NULL WHERE s.is_active GROUP BY s.id ORDER BY s.position`)).rows;
    const due = (await db.query(`${LEAD_SELECT} WHERE l.archived_at IS NULL AND l.next_follow_up <= ${TODAY_IST} AND NOT s.is_won AND NOT s.is_lost ORDER BY l.next_follow_up, l.id LIMIT 10`)).rows;
    const clients = req.auth!.permissions.has('clients.read')
      ? Number((await db.query(`SELECT count(*) AS n FROM clients WHERE archived_at IS NULL AND status = 'active'`)).rows[0].n) : null;
    const decided = totals.won + totals.lost;
    res.json({
      newLeads30d: totals.new_leads_30d, followUpsDue: totals.follow_ups_due, openLeads: totals.open_leads, openPipelineValue: Number(totals.open_value),
      won: totals.won, lost: totals.lost, winRatePercent: decided ? Math.round((totals.won / decided) * 100) : null, activeClients: clients,
      stages: stages.map((s) => ({ key: s.key, name: s.name, isWon: s.is_won, isLost: s.is_lost, count: s.count, value: Number(s.value) })),
      followUps: due.map(leadOut),
    });
  }));

  r.get('/pipeline/stages', requirePermission('leads.read'), wrap(async (_req, res) => {
    const q = await db.query('SELECT key, name, position, is_won, is_lost FROM pipeline_stages WHERE is_active ORDER BY position');
    res.json({ stages: q.rows.map((s) => ({ key: s.key, name: s.name, isWon: s.is_won, isLost: s.is_lost })) });
  }));

  // ---------- leads ----------
  r.get('/leads/export.csv', requirePermission('leads.export'), wrap(async (req, res) => {
    const f = leadFilter(req.query);
    const q = await db.query(`${LEAD_SELECT} ${f.sql} ORDER BY l.created_at DESC LIMIT 5000`, f.params);
    const head = ['id', 'name', 'email', 'phone', 'company', 'service', 'stage', 'estimated_value', 'next_follow_up', 'source', 'created_at'];
    const lines = [head.join(',')].concat(q.rows.map((x) => [x.id, x.name, x.email, x.phone, x.company, x.service_interest, x.stage_name,
      x.estimated_value, x.next_follow_up, x.source, new Date(x.created_at).toISOString()].map(csvCell).join(',')));
    await audit(db, { userId: uid(req), action: 'leads.exported', ip: req.ip, meta: { rows: q.rows.length } });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="leads.csv"');
    res.send(lines.join('\r\n') + '\r\n');
  }));

  r.get('/leads', requirePermission('leads.read'), wrap(async (req, res) => {
    const f = leadFilter(req.query);
    const page = Math.max(1, Number(req.query.page) || 1);
    const size = Math.min(100, Math.max(1, Number(req.query.pageSize) || 25));
    const total = Number((await db.query(`SELECT count(*) AS n FROM leads l JOIN pipeline_stages s ON s.id = l.stage_id ${f.sql}`, f.params)).rows[0].n);
    const rows = (await db.query(`${LEAD_SELECT} ${f.sql} ORDER BY l.created_at DESC, l.id DESC LIMIT ${size} OFFSET ${(page - 1) * size}`, f.params)).rows;
    res.json({ leads: rows.map(leadOut), total, page, pageSize: size });
  }));

  r.post('/leads', requirePermission('leads.write'), wrap(async (req, res) => {
    const p = createLead.safeParse(req.body);
    if (!p.success) return void bad(res, p.error);
    const d = p.data;
    if (!(await assigneeOk(d.assignedTo))) return void res.status(400).json({ error: 'Assigned user is not valid.', fields: { assignedTo: 'Choose an active team member.' } });
    if (!(await divisionOk(db, d.divisionId))) return void res.status(400).json({ error: 'Choose an active department.', fields: { divisionId: 'Choose an active department.' } });
    const ins = await db.query(`INSERT INTO leads (name,email,phone,company,service_interest,message,source,estimated_value,next_follow_up,assigned_to,division_id,consent,stage_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,false,(SELECT id FROM pipeline_stages WHERE key='new_lead')) RETURNING id`,
      [d.name, d.email ?? null, d.phone ?? null, d.company ?? null, d.service, d.message, d.source, d.estimatedValue ?? null, d.nextFollowUp ?? null, d.assignedTo ?? null, d.divisionId ?? null]);
    await audit(db, { userId: uid(req), action: 'lead.created', entity: 'lead', entityId: String(ins.rows[0].id), ip: req.ip });
    res.status(201).json({ id: Number(ins.rows[0].id) });
  }));

  r.get('/leads/:id', requirePermission('leads.read'), wrap(async (req, res) => {
    const i = id.safeParse(req.params.id);
    if (!i.success) return void res.status(404).json({ error: 'Lead not found.' });
    const l = await getLead(i.data);
    if (!l) return void res.status(404).json({ error: 'Lead not found.' });
    const acts = await db.query(`SELECT a.id, a.type, a.body, a.created_at, u.full_name AS author FROM lead_activities a LEFT JOIN users u ON u.id = a.user_id WHERE a.lead_id = $1 ORDER BY a.created_at DESC, a.id DESC LIMIT 200`, [i.data]);
    res.json({ lead: leadOut(l), activities: acts.rows.map((a) => ({ id: Number(a.id), type: a.type, body: a.body, createdAt: a.created_at, author: a.author })) });
  }));

  const COLS: Record<string, string> = { name: 'name', email: 'email', phone: 'phone', company: 'company', service: 'service_interest', message: 'message',
    estimatedValue: 'estimated_value', nextFollowUp: 'next_follow_up', assignedTo: 'assigned_to', divisionId: 'division_id' };
  r.patch('/leads/:id', requirePermission('leads.write'), wrap(async (req, res) => {
    const i = id.safeParse(req.params.id); const p = patchLead.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Lead not found.' });
    if (!p.success) return void bad(res, p.error);
    const keys = Object.keys(p.data) as (keyof typeof p.data)[];
    if (!keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    if (!(await assigneeOk(p.data.assignedTo))) return void res.status(400).json({ error: 'Assigned user is not valid.', fields: { assignedTo: 'Choose an active team member.' } });
    if ('divisionId' in p.data && !(await divisionOk(db, p.data.divisionId))) return void res.status(400).json({ error: 'Choose an active department.', fields: { divisionId: 'Choose an active department.' } });
    if (keys.includes('email') || keys.includes('phone')) {
      const cur = (await db.query('SELECT email, phone FROM leads WHERE id = $1', [i.data])).rows[0];
      if (cur && !(keys.includes('email') ? p.data.email : cur.email) && !(keys.includes('phone') ? p.data.phone : cur.phone))
        return void res.status(400).json({ error: 'A lead needs an email or a phone number.', fields: { email: 'Enter an email or a phone number.' } });
    }
    const sets = keys.map((k, n) => `${COLS[k]} = $${n + 2}`);
    const vals = keys.map((k) => (p.data[k] as unknown) ?? null);
    const u = await db.query(`UPDATE leads SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING id`, [i.data, ...vals]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Lead not found.' });
    await audit(db, { userId: uid(req), action: 'lead.updated', entity: 'lead', entityId: String(i.data), ip: req.ip, meta: { fields: keys } });
    res.json({ ok: true });
  }));

  r.post('/leads/:id/stage', requirePermission('leads.write'), wrap(async (req, res) => {
    const i = id.safeParse(req.params.id); const p = z.object({ stage: z.string().min(1).max(40) }).safeParse(req.body);
    if (!i.success || !p.success) return void res.status(400).json({ error: 'Invalid request.' });
    const out = await db.transaction(async (tx) => {
      const cur = (await tx.query(`SELECT l.id, s.name AS old_name FROM leads l JOIN pipeline_stages s ON s.id = l.stage_id WHERE l.id = $1 AND l.archived_at IS NULL FOR UPDATE OF l`, [i.data])).rows[0];
      const st = (await tx.query('SELECT id, name FROM pipeline_stages WHERE key = $1 AND is_active', [p.data.stage])).rows[0];
      if (!cur) return 404; if (!st) return 400;
      await tx.query('UPDATE leads SET stage_id = $1, updated_at = now() WHERE id = $2', [st.id, i.data]);
      await tx.query(`INSERT INTO lead_activities (lead_id, user_id, type, body) VALUES ($1,$2,'stage_change',$3)`, [i.data, uid(req), `Moved from ${cur.old_name} to ${st.name}`]);
      return 200;
    });
    if (out !== 200) return void res.status(out).json({ error: out === 404 ? 'Lead not found.' : 'Unknown stage.' });
    await audit(db, { userId: uid(req), action: 'lead.stage_changed', entity: 'lead', entityId: String(i.data), ip: req.ip, meta: { stage: p.data.stage } });
    res.json({ ok: true });
  }));

  r.post('/leads/:id/notes', requirePermission('leads.write'), wrap(async (req, res) => {
    const i = id.safeParse(req.params.id); const p = noteBody.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Lead not found.' });
    if (!p.success) return void bad(res, p.error);
    if (!(await db.query('SELECT 1 FROM leads WHERE id = $1', [i.data])).rows.length) return void res.status(404).json({ error: 'Lead not found.' });
    await db.query('INSERT INTO lead_activities (lead_id, user_id, type, body) VALUES ($1,$2,$3,$4)', [i.data, uid(req), p.data.type, p.data.body]);
    res.status(201).json({ ok: true });
  }));

  for (const [path, archive] of [['archive', true], ['restore', false]] as const) {
    r.post(`/leads/:id/${path}`, requirePermission('leads.write'), wrap(async (req, res) => {
      const i = id.safeParse(req.params.id);
      if (!i.success) return void res.status(404).json({ error: 'Lead not found.' });
      const u = await db.query(`UPDATE leads SET archived_at = ${archive ? 'now()' : 'NULL'}, updated_at = now() WHERE id = $1 RETURNING id`, [i.data]);
      if (!u.rows.length) return void res.status(404).json({ error: 'Lead not found.' });
      await audit(db, { userId: uid(req), action: archive ? 'lead.archived' : 'lead.restored', entity: 'lead', entityId: String(i.data), ip: req.ip });
      res.json({ ok: true });
    }));
  }

  // Convert a won agency lead. Looks for an existing client first (same email, same phone number, or same company) so the same customer is never
  // created twice: staff must either link the lead to that client or confirm a new one. Optionally starts a first project in the same step.
  const convertBody = z.object({ linkToClientId: z.number().int().positive().optional(), createNew: z.boolean().optional(),
    project: z.object({ name: z.string().trim().min(2).max(150), description: z.string().trim().max(2000).optional() }).strict().optional() }).strict()
    .refine((b) => !(b.linkToClientId && b.createNew), { message: 'Choose either an existing client or a new one, not both.' });
  r.post('/leads/:id/convert', requirePermission('leads.write'), requirePermission('clients.write'), wrap(async (req, res) => {
    const i = id.safeParse(req.params.id);
    if (!i.success) return void res.status(404).json({ error: 'Lead not found.' });
    const b = convertBody.safeParse(req.body ?? {});
    if (!b.success) return void res.status(400).json({ error: b.error.issues[0].message });
    if (b.data.project && !req.auth!.permissions.has('projects.write')) return void res.status(403).json({ error: 'You do not have permission to create projects.' });
    const result = await db.transaction(async (tx) => {
      const l = (await tx.query('SELECT id, name, company, email, phone, converted_client_id, archived_at FROM leads WHERE id = $1 FOR UPDATE', [i.data])).rows[0];
      if (!l) return { code: 404 as const };
      if (l.converted_client_id) return { code: 409 as const, reason: 'already_converted', clientId: Number(l.converted_client_id) };
      if (l.archived_at) return { code: 400 as const };
      let clientId: number; let linked = false;
      if (b.data.linkToClientId) {
        if (!(await tx.query('SELECT 1 FROM clients WHERE id = $1 AND archived_at IS NULL', [b.data.linkToClientId])).rows.length) return { code: 422 as const };
        clientId = b.data.linkToClientId; linked = true;
      } else {
        if (!b.data.createNew) {
          const digits = (l.phone ?? '').replace(/\D/g, ''); const last10 = digits.length >= 7 ? digits.slice(-10) : null;
          const dup = (await tx.query(`SELECT id, name, company, email, phone FROM clients WHERE archived_at IS NULL AND (
            ($1::text IS NOT NULL AND lower(email) = lower($1)) OR ($2::text IS NOT NULL AND right(regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g'), 10) = $2)
            OR ($3::text IS NOT NULL AND lower(company) = lower($3))) ORDER BY id LIMIT 5`, [l.email, last10, l.company])).rows;
          if (dup.length) return { code: 409 as const, reason: 'possible_duplicate', duplicates: dup.map((d: any) => ({ id: Number(d.id), name: d.name, company: d.company, email: d.email, phone: d.phone })) };
        }
        const c = await tx.query(`INSERT INTO clients (name, company, email, phone, source_lead_id, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
          [l.name, l.company, l.email, l.phone, l.id, uid(req)]);
        clientId = Number(c.rows[0].id);
      }
      await tx.query(`UPDATE leads SET converted_client_id = $1, stage_id = (SELECT id FROM pipeline_stages WHERE key = 'won'), updated_at = now() WHERE id = $2`, [clientId, l.id]);
      let projectId: number | null = null;
      if (b.data.project) projectId = Number((await tx.query(`INSERT INTO projects (client_id, name, description) VALUES ($1,$2,$3) RETURNING id`, [clientId, b.data.project.name, b.data.project.description ?? null])).rows[0].id);
      await tx.query(`INSERT INTO lead_activities (lead_id, user_id, type, body) VALUES ($1,$2,'system',$3)`, [l.id, uid(req), `${linked ? 'Linked to existing client' : 'Converted to client'} #${clientId}${projectId ? `; project #${projectId} created` : ''}`]);
      return { code: 201 as const, clientId, linked, projectId };
    });
    if (result.code === 404) return void res.status(404).json({ error: 'Lead not found.' });
    if (result.code === 400) return void res.status(400).json({ error: 'Restore this lead before converting it.' });
    if (result.code === 422) return void res.status(400).json({ error: 'Choose an active client.' });
    if (result.code === 409 && result.reason === 'already_converted') return void res.status(409).json({ error: 'This lead is already a client.', reason: result.reason, clientId: result.clientId });
    if (result.code === 409) return void res.status(409).json({ error: 'A similar client already exists. Use that client, or confirm a new one.', reason: result.reason, duplicates: result.duplicates });
    await audit(db, { userId: uid(req), action: 'lead.converted', entity: 'lead', entityId: String(i.data), ip: req.ip, meta: { clientId: result.clientId, linked: result.linked, projectId: result.projectId } });
    if (result.projectId) await audit(db, { userId: uid(req), action: 'project.created', entity: 'project', entityId: String(result.projectId), ip: req.ip, meta: { fromLead: i.data } });
    res.status(201).json({ clientId: result.clientId, linked: result.linked, projectId: result.projectId });
  }));

  // ---------- clients ----------
  r.get('/clients', requirePermission('clients.read'), wrap(async (req, res) => {
    const where: string[] = []; const params: unknown[] = [];
    where.push(req.query.archived === '1' ? 'archived_at IS NOT NULL' : 'archived_at IS NULL');
    if (req.query.status === 'active' || req.query.status === 'inactive') { params.push(req.query.status); where.push(`status = $${params.length}`); }
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      params.push(`%${likeEscape(req.query.search.trim().slice(0, 100))}%`); const n = `$${params.length}`;
      where.push(`(name ILIKE ${n} OR email ILIKE ${n} OR phone ILIKE ${n} OR company ILIKE ${n})`);
    }
    const page = Math.max(1, Number(req.query.page) || 1); const size = Math.min(100, Math.max(1, Number(req.query.pageSize) || 25));
    const w = `WHERE ${where.join(' AND ')}`;
    const total = Number((await db.query(`SELECT count(*) AS n FROM clients ${w}`, params)).rows[0].n);
    const rows = (await db.query(`SELECT * FROM clients ${w} ORDER BY lower(name), id LIMIT ${size} OFFSET ${(page - 1) * size}`, params)).rows;
    res.json({ clients: rows.map(clientOut), total, page, pageSize: size });
  }));

  r.post('/clients', requirePermission('clients.write'), wrap(async (req, res) => {
    const p = createClient.safeParse(req.body);
    if (!p.success) return void bad(res, p.error);
    const d = p.data;
    const c = await db.query(`INSERT INTO clients (name, company, email, phone, status, notes, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [d.name, d.company ?? null, d.email ?? null, d.phone ?? null, d.status, d.notes ?? null, uid(req)]);
    await audit(db, { userId: uid(req), action: 'client.created', entity: 'client', entityId: String(c.rows[0].id), ip: req.ip });
    res.status(201).json({ id: Number(c.rows[0].id) });
  }));

  r.get('/clients/:id', requirePermission('clients.read'), wrap(async (req, res) => {
    const i = id.safeParse(req.params.id);
    if (!i.success) return void res.status(404).json({ error: 'Client not found.' });
    const c = (await db.query('SELECT * FROM clients WHERE id = $1', [i.data])).rows[0];
    if (!c) return void res.status(404).json({ error: 'Client not found.' });
    const notes = await db.query(`SELECT n.id, n.type, n.body, n.created_at, u.full_name AS author FROM client_notes n LEFT JOIN users u ON u.id = n.user_id WHERE n.client_id = $1 ORDER BY n.created_at DESC, n.id DESC LIMIT 200`, [i.data]);
    res.json({ client: clientOut(c), notes: notes.rows.map((n) => ({ id: Number(n.id), type: n.type, body: n.body, createdAt: n.created_at, author: n.author })) });
  }));

  const CCOLS: Record<string, string> = { name: 'name', company: 'company', email: 'email', phone: 'phone', status: 'status', notes: 'notes' };
  r.patch('/clients/:id', requirePermission('clients.write'), wrap(async (req, res) => {
    const i = id.safeParse(req.params.id); const p = patchClient.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Client not found.' });
    if (!p.success) return void bad(res, p.error);
    const keys = Object.keys(p.data) as (keyof typeof p.data)[];
    if (!keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    const u = await db.query(`UPDATE clients SET ${keys.map((k, n) => `${CCOLS[k]} = $${n + 2}`).join(', ')}, updated_at = now() WHERE id = $1 RETURNING id`, [i.data, ...keys.map((k) => (p.data[k] as unknown) ?? null)]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Client not found.' });
    await audit(db, { userId: uid(req), action: 'client.updated', entity: 'client', entityId: String(i.data), ip: req.ip, meta: { fields: keys } });
    res.json({ ok: true });
  }));

  r.post('/clients/:id/notes', requirePermission('clients.write'), wrap(async (req, res) => {
    const i = id.safeParse(req.params.id); const p = noteBody.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Client not found.' });
    if (!p.success) return void bad(res, p.error);
    if (!(await db.query('SELECT 1 FROM clients WHERE id = $1', [i.data])).rows.length) return void res.status(404).json({ error: 'Client not found.' });
    await db.query('INSERT INTO client_notes (client_id, user_id, type, body) VALUES ($1,$2,$3,$4)', [i.data, uid(req), p.data.type, p.data.body]);
    res.status(201).json({ ok: true });
  }));

  for (const [path, archive] of [['archive', true], ['restore', false]] as const) {
    r.post(`/clients/:id/${path}`, requirePermission('clients.write'), wrap(async (req, res) => {
      const i = id.safeParse(req.params.id);
      if (!i.success) return void res.status(404).json({ error: 'Client not found.' });
      const u = await db.query(`UPDATE clients SET archived_at = ${archive ? 'now()' : 'NULL'}, updated_at = now() WHERE id = $1 RETURNING id`, [i.data]);
      if (!u.rows.length) return void res.status(404).json({ error: 'Client not found.' });
      await audit(db, { userId: uid(req), action: archive ? 'client.archived' : 'client.restored', entity: 'client', entityId: String(i.data), ip: req.ip });
      res.json({ ok: true });
    }));
  }
  return r;
}
