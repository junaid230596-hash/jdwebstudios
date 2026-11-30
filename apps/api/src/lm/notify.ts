import type { Db } from '../db.js';
import { config } from '../config.js';

export interface LeadMailSender { send(to: string, subject: string, text: string): Promise<void> }
const clean = (s: string, n: number) => s.replace(/[\r\n]+/g, ' ').trim().slice(0, n);
const when = (d: Date) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
const link = (id: number) => `${config.PORTAL_URL.replace(/\/$/, '')}/leads/${id}`;

export async function notifyEmails(db: Db, workspaceId: number): Promise<string[]> {
  const w = (await db.query('SELECT settings FROM lm_workspaces WHERE id = $1 AND status = $2', [workspaceId, 'active'])).rows[0];
  const list = w?.settings?.notifyEmails; return Array.isArray(list) ? list.filter((x: unknown) => typeof x === 'string') : [];
}
async function enqueue(db: Db, o: { workspaceId: number; leadId: number; kind: string; subject: string; body: string; dedupe: string; to: string[] }) {
  for (const to of o.to) await db.query(`INSERT INTO lm_outbox (workspace_id, lead_id, kind, to_email, subject, body, dedupe_key) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (workspace_id, dedupe_key) DO NOTHING`,
    [o.workspaceId, o.leadId, o.kind, to, clean(o.subject, 200), o.body.slice(0, 5000), `${o.dedupe}:${to}`]);
}

/** Called when a lead is created. Never throws. */
export async function queueNewLeadEmail(db: Db, workspaceId: number, leadId: number): Promise<void> {
  try {
    const to = await notifyEmails(db, workspaceId); if (!to.length) return;
    const l = (await db.query(`SELECT l.name, l.email, l.phone, l.company, l.message, l.source, w.name AS ws FROM lm_leads l JOIN lm_workspaces w ON w.id = l.workspace_id WHERE l.id = $1 AND l.workspace_id = $2`, [leadId, workspaceId])).rows[0]; if (!l) return;
    await enqueue(db, { workspaceId, leadId, kind: 'new_lead', to, dedupe: `new:${leadId}`, subject: `New lead: ${clean(l.name, 80)} (${clean(l.ws, 60)})`,
      body: `You have a new lead.\n\nName: ${clean(l.name, 100)}\nEmail: ${l.email ?? '-'}\nPhone: ${l.phone ?? '-'}\nCompany: ${l.company ?? '-'}\nSource: ${l.source}\n\nMessage:\n${(l.message ?? '-').slice(0, 500)}\n\nOpen it: ${link(leadId)}\n` });
  } catch (e) { console.error('new lead email queue failed', (e as Error).message); }
}

/** Scheduled step: follow-ups that have come due, and leads nobody has touched for 3 days. Idempotent. */
export async function queueScheduled(db: Db, now = new Date()): Promise<{ followUps: number; stale: number }> {
  let followUps = 0, stale = 0;
  const due = (await db.query(`SELECT l.id, l.workspace_id, l.name, l.next_follow_up, w.name AS ws FROM lm_leads l JOIN lm_workspaces w ON w.id = l.workspace_id AND w.status = 'active'
    WHERE l.archived_at IS NULL AND l.next_follow_up IS NOT NULL AND l.next_follow_up <= $1 AND (l.reminder_sent_at IS NULL OR l.reminder_sent_at < l.next_follow_up) LIMIT 200`, [now.toISOString()])).rows;
  for (const l of due) {
    const to = await notifyEmails(db, Number(l.workspace_id));
    await enqueue(db, { workspaceId: Number(l.workspace_id), leadId: Number(l.id), kind: 'follow_up_due', to, dedupe: `fu:${l.id}:${new Date(l.next_follow_up).toISOString()}`,
      subject: `Follow-up due: ${clean(l.name, 80)}`, body: `A follow-up was scheduled for ${when(new Date(l.next_follow_up))}.\n\nLead: ${clean(l.name, 100)} (${clean(l.ws, 60)})\nOpen it: ${link(Number(l.id))}\n` });
    await db.query('UPDATE lm_leads SET reminder_sent_at = $2 WHERE id = $1', [l.id, now.toISOString()]); followUps++;
  }
  const old = (await db.query(`SELECT l.id, l.workspace_id, l.name, w.name AS ws FROM lm_leads l JOIN lm_workspaces w ON w.id = l.workspace_id AND w.status = 'active' JOIN lm_stages s ON s.id = l.stage_id AND s.workspace_id = l.workspace_id
    WHERE l.archived_at IS NULL AND l.stale_alerted_at IS NULL AND NOT s.is_won AND NOT s.is_lost AND l.updated_at < $1::timestamptz - interval '3 days' LIMIT 200`, [now.toISOString()])).rows;
  for (const l of old) {
    const to = await notifyEmails(db, Number(l.workspace_id));
    await enqueue(db, { workspaceId: Number(l.workspace_id), leadId: Number(l.id), kind: 'stale_lead', to, dedupe: `stale:${l.id}`,
      subject: `No activity for 3 days: ${clean(l.name, 80)}`, body: `This lead has had no activity for 3 days.\n\nLead: ${clean(l.name, 100)} (${clean(l.ws, 60)})\nOpen it: ${link(Number(l.id))}\n` });
    await db.query('UPDATE lm_leads SET stale_alerted_at = $2 WHERE id = $1', [l.id, now.toISOString()]); stale++;
  }
  return { followUps, stale };
}

/** Worker step: send waiting emails. With no sender configured nothing is sent and nothing is lost; rows older than 7 days expire. */
export async function sendOutbox(db: Db, sender: LeadMailSender | null, now = new Date(), limit = 20): Promise<{ sent: number; failed: number }> {
  await db.query(`UPDATE lm_outbox SET status = 'expired' WHERE status = 'pending' AND created_at < $1::timestamptz - interval '7 days'`, [now.toISOString()]);
  if (!sender) return { sent: 0, failed: 0 };
  const rows = (await db.query(`UPDATE lm_outbox SET next_attempt_at = $1::timestamptz + interval '5 minutes' WHERE id IN
    (SELECT id FROM lm_outbox WHERE status = 'pending' AND next_attempt_at <= $1::timestamptz ORDER BY id LIMIT ${Math.min(limit, 100)} FOR UPDATE SKIP LOCKED) RETURNING id, to_email, subject, body, attempts`, [now.toISOString()])).rows;
  let sent = 0, failed = 0;
  for (const r of rows) {
    try { await sender.send(r.to_email, r.subject, r.body); await db.query(`UPDATE lm_outbox SET status = 'sent', sent_at = $2, attempts = attempts + 1, last_error = NULL WHERE id = $1`, [r.id, now.toISOString()]); sent++; }
    catch (e) { const dead = r.attempts + 1 >= 5; await db.query(`UPDATE lm_outbox SET status = $2, attempts = attempts + 1, last_error = $3 WHERE id = $1`, [r.id, dead ? 'failed' : 'pending', ((e as Error).message ?? 'error').slice(0, 250)]); failed++; }
  }
  return { sent, failed };
}
