import type { Db } from '../db.js';

export const DATE = /^\d{4}-\d{2}-\d{2}$/;
const IST_OFFSET_MS = 5.5 * 3600_000;
export const todayIst = (now = new Date()) => new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86400_000).toISOString().slice(0, 10);
export const validDate = (s: string) => { if (!DATE.test(s)) return false; const t = Date.parse(`${s}T00:00:00Z`); return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s; };

/** Days are Indian days (Asia/Kolkata). `from` and `to` are inclusive. Default: the last 30 days. */
export function parseRange(q: { from?: unknown; to?: unknown }, now = new Date()): { from: string; to: string } | { error: string } {
  const to = typeof q.to === 'string' && q.to ? q.to : todayIst(now); const from = typeof q.from === 'string' && q.from ? q.from : addDays(to, -29);
  if (!validDate(from) || !validDate(to)) return { error: 'Dates must look like 2026-11-27.' };
  if (to < from) return { error: 'The end date must not be before the start date.' };
  if (addDays(from, 366) < to) return { error: 'Choose a range of at most one year.' };
  return { from, to };
}
const RANGE = (a: string, b: string) => `l.created_at >= ($${a}::date)::timestamp AT TIME ZONE 'Asia/Kolkata' AND l.created_at < (($${b}::date + 1))::timestamp AT TIME ZONE 'Asia/Kolkata'`;

/** Numbers come only from lm_leads rows in the given workspaces. Counts of "now" (unread, follow-ups due) ignore the date range. */
export async function buildReport(db: Db, workspaceIds: number[], from: string, to: string) {
  const p = [workspaceIds, from, to]; const where = `l.workspace_id = ANY($1::bigint[]) AND l.archived_at IS NULL AND ${RANGE('2', '3')}`;
  const sum = (await db.query(`SELECT count(*)::int AS total, count(*) FILTER (WHERE s.is_won)::int AS won, count(*) FILTER (WHERE s.is_lost)::int AS lost
    FROM lm_leads l JOIN lm_stages s ON s.id = l.stage_id AND s.workspace_id = l.workspace_id WHERE ${where}`, p)).rows[0];
  const now = (await db.query(`SELECT count(*) FILTER (WHERE NOT l.is_read)::int AS unread, count(*) FILTER (WHERE l.next_follow_up IS NOT NULL AND l.next_follow_up <= now())::int AS follow_ups_due
    FROM lm_leads l WHERE l.workspace_id = ANY($1::bigint[]) AND l.archived_at IS NULL`, [workspaceIds])).rows[0];
  const byStage = (await db.query(`SELECT s.key, min(s.name) AS name, min(s.position)::int AS position, count(*)::int AS count FROM lm_leads l JOIN lm_stages s ON s.id = l.stage_id AND s.workspace_id = l.workspace_id
    WHERE ${where} GROUP BY s.key ORDER BY min(s.position), s.key`, p)).rows;
  const bySource = (await db.query(`SELECT l.source, count(*)::int AS count FROM lm_leads l WHERE ${where} GROUP BY l.source ORDER BY count(*) DESC, l.source`, p)).rows;
  const days = (await db.query(`SELECT to_char(l.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, count(*)::int AS count FROM lm_leads l WHERE ${where} GROUP BY 1`, p)).rows;
  const dayMap = new Map(days.map((d: any) => [d.day, d.count])); const byDay: { day: string; count: number }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) byDay.push({ day: d, count: (dayMap.get(d) as number) ?? 0 });
  const fr = (await db.query(`SELECT avg(extract(epoch FROM (fa.at - l.created_at)) / 3600)::float8 AS hours FROM lm_leads l
    JOIN LATERAL (SELECT min(a.created_at) AS at FROM lm_lead_activities a WHERE a.lead_id = l.id AND a.workspace_id = l.workspace_id AND a.user_id IS NOT NULL
      AND a.type IN ('stage_change','note','call','email','meeting','follow_up')) fa ON fa.at IS NOT NULL WHERE ${where}`, p)).rows[0];
  return { range: { from, to },
    summary: { total: sum.total, won: sum.won, lost: sum.lost, open: sum.total - sum.won - sum.lost, conversionRate: sum.total ? Math.round((sum.won / sum.total) * 1000) / 10 : null,
      avgFirstResponseHours: fr.hours == null ? null : Math.round(Number(fr.hours) * 10) / 10 },
    now: { unread: now.unread, followUpsDue: now.follow_ups_due }, byStage, bySource, byDay };
}

export async function workspaceTable(db: Db, from: string, to: string) {
  return (await db.query(`SELECT w.id, w.name, w.status, count(l.id)::int AS total, count(l.id) FILTER (WHERE s.is_won)::int AS won, count(l.id) FILTER (WHERE s.is_lost)::int AS lost
    FROM lm_workspaces w LEFT JOIN lm_leads l ON l.workspace_id = w.id AND l.archived_at IS NULL AND ${RANGE('1', '2')}
    LEFT JOIN lm_stages s ON s.id = l.stage_id AND s.workspace_id = l.workspace_id WHERE w.status <> 'archived' GROUP BY w.id, w.name, w.status ORDER BY count(l.id) DESC, w.name`, [from, to])).rows;
}

// ---------- CSV ----------
/** Spreadsheet programs run cells that start with = + - @ as formulas; a leading apostrophe makes them plain text. */
export function csvCell(v: unknown): string {
  let s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const MAX_EXPORT_ROWS = 10_000;
export async function countExportRows(db: Db, workspaceId: number, from: string, to: string) {
  return Number((await db.query(`SELECT count(*) AS n FROM lm_leads l WHERE l.workspace_id = $1 AND l.archived_at IS NULL AND ${RANGE('2', '3')}`, [workspaceId, from, to])).rows[0].n);
}
export async function buildCsv(db: Db, workspaceId: number, from: string, to: string): Promise<{ csv: string; rows: number }> {
  const defs = (await db.query('SELECT key, label FROM lm_custom_fields WHERE workspace_id = $1 ORDER BY position, key', [workspaceId])).rows;
  const rows = (await db.query(`SELECT l.created_at, l.name, l.email, l.phone, l.company, l.website, l.source, l.source_detail, s.name AS stage, l.priority, l.message, l.consent, l.next_follow_up, l.tags, l.custom
    FROM lm_leads l JOIN lm_stages s ON s.id = l.stage_id AND s.workspace_id = l.workspace_id WHERE l.workspace_id = $1 AND l.archived_at IS NULL AND ${RANGE('2', '3')} ORDER BY l.created_at, l.id LIMIT ${MAX_EXPORT_ROWS + 1}`, [workspaceId, from, to])).rows;
  if (rows.length > MAX_EXPORT_ROWS) throw new Error('too many rows');
  const head = ['Received (IST)', 'Name', 'Email', 'Phone', 'Company', 'Website', 'Source', 'Source detail', 'Stage', 'Priority', 'Message', 'Consent given', 'Next follow-up', 'Tags', ...defs.map((d: any) => d.label)];
  const ist = (d: Date | null) => (d ? new Date(new Date(d).getTime() + IST_OFFSET_MS).toISOString().replace('T', ' ').slice(0, 16) : '');
  const lines = [head.map(csvCell).join(',')];
  for (const r of rows) lines.push([ist(r.created_at), r.name, r.email, r.phone, r.company, r.website, r.source, r.source_detail, r.stage, r.priority, r.message, r.consent ? 'Yes' : 'No', ist(r.next_follow_up), (r.tags ?? []).join('; '),
    ...defs.map((d: any) => (r.custom ?? {})[d.key])].map(csvCell).join(','));
  return { csv: '\ufeff' + lines.join('\r\n') + '\r\n', rows: rows.length }; // BOM so Excel reads names in any language correctly
}

// ---------- export requests (shared by staff and client routes) ----------
export const EXPORT_VALID_HOURS = 48;
export function exportState(r: { approval_status: string; decided_at: Date | string | null; downloaded_at: Date | string | null }, now = new Date()): 'waiting' | 'rejected' | 'ready' | 'downloaded' | 'expired' {
  if (r.approval_status === 'rejected' || r.approval_status === 'cancelled') return 'rejected';
  if (r.approval_status !== 'approved') return 'waiting';
  if (r.downloaded_at) return 'downloaded';
  return r.decided_at && now.getTime() > new Date(r.decided_at).getTime() + EXPORT_VALID_HOURS * 3600_000 ? 'expired' : 'ready';
}
export async function createExportRequest(db: Db, o: { workspaceId: number; workspaceName: string; userId: string; type: 'staff' | 'client'; from: string; to: string; autoApprove: boolean; rows: number }) {
  return db.transaction(async (tx) => {
    const title = `Lead export: ${o.workspaceName} (${o.from} to ${o.to})`.slice(0, 180);
    const details = `${o.type === 'client' ? 'A client user' : 'A staff member'} asked to download ${o.rows} lead(s) with names, emails, phone numbers and messages from the Lead Manager workspace "${o.workspaceName}", received ${o.from} to ${o.to}. The file can be downloaded once, within ${EXPORT_VALID_HOURS} hours of approval.`;
    const a = await tx.query(`INSERT INTO approval_requests (requested_by, request_type, title, details, status, decided_by, decided_at, decision_note)
      VALUES ($1,'data_access',$2,$3,$4,$5,$6,$7) RETURNING id`, [o.userId, title, details, o.autoApprove ? 'approved' : 'pending', o.autoApprove ? o.userId : null, o.autoApprove ? new Date().toISOString() : null, o.autoApprove ? 'Requested by the founder' : null]);
    const e = await tx.query(`INSERT INTO lm_export_requests (workspace_id, requested_by, requested_by_type, approval_id, from_date, to_date) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [o.workspaceId, o.userId, o.type, a.rows[0].id, o.from, o.to]);
    return { id: Number(e.rows[0].id), approvalId: Number(a.rows[0].id) };
  });
}
export const EXPORT_COLS = `e.id, e.from_date::text AS from_date, e.to_date::text AS to_date, e.created_at, e.downloaded_at, e.row_count, e.requested_by, a.status AS approval_status, a.decided_at, a.decision_note`;
