import { createHmac } from 'node:crypto';
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { Db } from '../db.js';
import { decrypt, encryptionKey } from './crypto.js';

export const EVENTS = ['lead.created', 'lead.stage_changed'] as const;
const BACKOFF_MIN = [1, 5, 30, 120, 360]; // minutes between attempts; 6 attempts in total
const MAX_ATTEMPTS = BACKOFF_MIN.length + 1;
const DISABLE_AFTER = 10; // consecutive failed attempts across deliveries

export function isPrivateIp(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^\[|\]$/g, '');
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v); if (mapped) return isPrivateIp(mapped[1]);
  if (isIP(v) === 4) {
    const [a, b] = v.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || a >= 224;
  }
  if (isIP(v) === 6) return v === '::' || v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('ff');
  return true;
}
export type Resolver = (host: string) => Promise<string[]>;
export const defaultResolver: Resolver = async (h) => (await dnsLookup(h, { all: true })).map((a) => a.address);

/** Webhooks may only call public https addresses: blocks localhost, private networks and cloud metadata addresses. */
export async function assertPublicUrl(raw: string, resolve: Resolver = defaultResolver): Promise<URL> {
  let u: URL; try { u = new URL(raw); } catch { throw new Error('Enter a valid https address.'); }
  if (u.protocol !== 'https:') throw new Error('The address must start with https://');
  if (u.username || u.password) throw new Error('The address must not contain a username or password.');
  if (u.port && u.port !== '443') throw new Error('Only the standard https port is allowed.');
  if (isIP(u.hostname.replace(/^\[|\]$/g, ''))) throw new Error('Use a website name, not an IP address.');
  if (/^localhost$|\.local$|\.internal$/i.test(u.hostname)) throw new Error('That address is not publicly reachable.');
  const ips = await resolve(u.hostname).catch(() => { throw new Error('That website name could not be found.'); });
  if (!ips.length || ips.some(isPrivateIp)) throw new Error('That address is not publicly reachable.');
  return u;
}

export function sign(secret: string, timestamp: number, body: string) { return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex'); }

const leadData = (l: any) => ({ id: Number(l.id), name: l.name, email: l.email, phone: l.phone, company: l.company, website: l.website, message: l.message, source: l.source,
  stage: { key: l.stage_key, name: l.stage_name }, customFields: l.custom ?? {}, createdAt: l.created_at });
export async function leadPayload(db: Db, workspaceId: number, leadId: number) {
  const l = (await db.query(`SELECT l.*, s.key AS stage_key, s.name AS stage_name FROM lm_leads l JOIN lm_stages s ON s.id = l.stage_id AND s.workspace_id = l.workspace_id WHERE l.id = $1 AND l.workspace_id = $2`, [leadId, workspaceId])).rows[0];
  return l ? leadData(l) : null;
}

/** Queue one delivery per active webhook that subscribes to the event. Never throws: a webhook problem must not break the lead flow. */
export async function queueEvent(db: Db, workspaceId: number, event: string, data: unknown): Promise<number[]> {
  try {
    const hooks = (await db.query(`SELECT id FROM lm_webhooks WHERE workspace_id = $1 AND is_active AND events @> $2::jsonb`, [workspaceId, JSON.stringify([event])])).rows;
    const ids: number[] = [];
    for (const h of hooks) {
      const ins = await db.query(`INSERT INTO lm_webhook_deliveries (workspace_id, webhook_id, event, lead_id, outcome, payload, next_attempt_at) VALUES ($1,$2,$3,$4,'pending',$5::jsonb, now()) RETURNING id`,
        [workspaceId, h.id, event, (data as { id?: number })?.id ?? null, JSON.stringify({ event, createdAt: new Date().toISOString(), data })]);
      ids.push(Number(ins.rows[0].id));
    }
    return ids;
  } catch (e) { console.error('webhook queue failed', (e as Error).message); return []; }
}

export interface DeliverDeps { fetchImpl?: typeof fetch; resolve?: Resolver; now?: () => Date; key?: Buffer | null }

/** Attempt one delivery. Updates the delivery row and the webhook's failure count. Returns the outcome. */
export async function attemptDelivery(db: Db, deliveryId: number, deps: DeliverDeps = {}): Promise<'delivered' | 'retry' | 'failed' | 'skipped'> {
  const f = deps.fetchImpl ?? fetch; const now = deps.now?.() ?? new Date(); const key = deps.key === undefined ? encryptionKey() : deps.key;
  const d = (await db.query(`SELECT d.id, d.workspace_id, d.webhook_id, d.event, d.attempt, d.payload, w.url, w.signing_secret_enc, w.is_active
    FROM lm_webhook_deliveries d JOIN lm_webhooks w ON w.id = d.webhook_id AND w.workspace_id = d.workspace_id WHERE d.id = $1 AND d.outcome = 'pending'`, [deliveryId])).rows[0];
  if (!d || !d.is_active) return 'skipped';
  let status: number | null = null; let error: string | null = null;
  try {
    if (!key) throw new Error('signing key not configured');
    const url = await assertPublicUrl(d.url, deps.resolve);
    const body = JSON.stringify({ id: Number(d.id), ...d.payload });
    const ts = Math.floor(now.getTime() / 1000);
    const res = await f(url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'JDWebStudios-LeadManager/1', 'X-JDLM-Event': d.event, 'X-JDLM-Delivery': String(d.id),
        'X-JDLM-Signature': `t=${ts},v1=${sign(decrypt(d.signing_secret_enc, key), ts, body)}` }, body });
    status = res.status; if (!(res.status >= 200 && res.status < 300)) error = `HTTP ${res.status}`;
  } catch (e) { error = ((e as Error).name === 'TimeoutError' ? 'timed out' : (e as Error).message).slice(0, 250); }
  if (!error) {
    await db.query(`UPDATE lm_webhook_deliveries SET outcome = 'delivered', http_status = $2, delivered_at = $3, error = NULL, next_attempt_at = NULL WHERE id = $1`, [d.id, status, now.toISOString()]);
    await db.query('UPDATE lm_webhooks SET consecutive_failures = 0 WHERE id = $1', [d.webhook_id]);
    return 'delivered';
  }
  const attempt = Number(d.attempt); const final = attempt >= MAX_ATTEMPTS;
  await db.query(`UPDATE lm_webhook_deliveries SET outcome = $2, http_status = $3, error = $4, attempt = attempt + 1, next_attempt_at = $5 WHERE id = $1`,
    [d.id, final ? 'failed' : 'pending', status, error, final ? null : new Date(now.getTime() + BACKOFF_MIN[attempt - 1] * 60_000).toISOString()]);
  const hook = (await db.query(`UPDATE lm_webhooks SET consecutive_failures = consecutive_failures + 1 WHERE id = $1 RETURNING consecutive_failures`, [d.webhook_id])).rows[0];
  if (hook && hook.consecutive_failures >= DISABLE_AFTER)
    await db.query(`UPDATE lm_webhooks SET is_active = false, disabled_reason = 'Turned off after repeated failures' WHERE id = $1`, [d.webhook_id]);
  return final ? 'failed' : 'retry';
}

/** Worker step: claim due deliveries (safe with several app instances) and attempt them. */
export async function deliverDue(db: Db, deps: DeliverDeps = {}, limit = 20): Promise<number> {
  const now = deps.now?.() ?? new Date();
  const claimed = (await db.query(`UPDATE lm_webhook_deliveries SET next_attempt_at = $1::timestamptz + interval '2 minutes' WHERE id IN
    (SELECT id FROM lm_webhook_deliveries WHERE outcome = 'pending' AND next_attempt_at <= $1::timestamptz ORDER BY next_attempt_at LIMIT ${Math.min(limit, 100)} FOR UPDATE SKIP LOCKED) RETURNING id`, [now.toISOString()])).rows;
  for (const c of claimed) await attemptDelivery(db, Number(c.id), deps);
  return claimed.length;
}
