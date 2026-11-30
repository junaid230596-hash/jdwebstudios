import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { ORIGIN, addUser, setup } from './helpers.js';
import { assertPublicUrl, attemptDelivery, deliverDue, isPrivateIp, queueEvent, sign } from '../src/lm/webhooks.js';
import { decrypt, encrypt, encryptionKey } from '../src/lm/crypto.js';
import { queueScheduled, sendOutbox } from '../src/lm/notify.js';

const O = { Origin: ORIGIN };
const PUBLIC_IP = async () => ['93.184.216.34'];
const hours = (n: number) => new Date(Date.now() + n * 3600_000);

function fakeFetch(status = 200) {
  const calls: { url: string; headers: Record<string, string>; body: string }[] = []; let code = status;
  const impl = (async (url: URL | string, init: RequestInit) => { calls.push({ url: String(url), headers: init.headers as Record<string, string>, body: String(init.body) }); return { status: code } as Response; }) as typeof fetch;
  return { impl, calls, set: (c: number) => { code = c; } };
}
async function world() {
  const ff = fakeFetch();
  const w = await setup(1000, 1000, { globalLimit: 100000, intakeLimit: 1000, lmDeliver: { fetchImpl: ff.impl, resolve: PUBLIC_IP } });
  await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] }); await addUser(w.db, { email: 'sales@example.com', roles: ['sales'] });
  const boss = (await w.login('boss@example.com')).a; const sales = (await w.login('sales@example.com')).a;
  const mk = async (name: string) => {
    const clientId = (await boss.post('/api/admin/clients').set(O).send({ name })).body.id;
    const id = (await boss.post('/api/admin/lm/workspaces').set(O).send({ clientId, name, slug: name.toLowerCase() })).body.id as number;
    const key = (await boss.post(`/api/admin/lm/workspaces/${id}/credentials`).set(O).send({ label: 'Site' })).body.key as string;
    return { id, key, clientId };
  };
  const intake = (key: string, b: object) => require_request(w.app).post('/api/lm/intake').set('Authorization', `Bearer ${key}`).send(b);
  const hook = async (ws: number, events = ['lead.created', 'lead.stage_changed'], url = 'https://hooks.client.example/leads') => {
    const r = await boss.post(`/api/admin/lm/workspaces/${ws}/webhooks`).set(O).send({ url, events }); expect(r.status, JSON.stringify(r.body)).toBe(201); return r.body as { id: number; signingSecret: string };
  };
  return { ...w, ff, boss, sales, mk, intake, hook, deps: { fetchImpl: ff.impl, resolve: PUBLIC_IP } };
}
import request from 'supertest';
const require_request = request;

describe('webhook safety helpers', () => {
  it('classifies private and public addresses', () => {
    for (const ip of ['10.0.0.1', '127.0.0.1', '169.254.169.254', '172.16.5.5', '192.168.1.1', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '224.0.0.1']) expect(isPrivateIp(ip), ip).toBe(true);
    for (const ip of ['93.184.216.34', '8.8.8.8', '2606:4700:4700::1111']) expect(isPrivateIp(ip), ip).toBe(false);
  });
  it('accepts only public https addresses', async () => {
    await expect(assertPublicUrl('https://hooks.example.com/x', PUBLIC_IP)).resolves.toBeTruthy();
    for (const u of ['http://hooks.example.com', 'https://localhost/x', 'https://127.0.0.1/x', 'https://[::1]/x', 'https://user:pw@hooks.example.com', 'https://hooks.example.com:8443/x', 'https://printer.local/x', 'ftp://x.example.com', 'nonsense'])
      await expect(assertPublicUrl(u, PUBLIC_IP), u).rejects.toThrow();
    for (const bad of ['10.1.1.1', '169.254.169.254', '::1']) await expect(assertPublicUrl('https://evil.example.com', async () => [bad])).rejects.toThrow(/not publicly reachable/);
    await expect(assertPublicUrl('https://evil.example.com', async () => ['93.184.216.34', '10.0.0.1'])).rejects.toThrow(); // any private answer blocks
    await expect(assertPublicUrl('https://nope.example.com', async () => { throw new Error('ENOTFOUND'); })).rejects.toThrow(/could not be found/);
  });
  it('encrypts secrets so the wrong key cannot read them', () => {
    const key = encryptionKey({ NODE_ENV: 'test' })!; const blob = encrypt('whsec_abc', key);
    expect(blob).not.toContain('whsec_abc'); expect(decrypt(blob, key)).toBe('whsec_abc');
    expect(() => decrypt(blob, Buffer.alloc(32, 1))).toThrow();
    expect(encryptionKey({ NODE_ENV: 'production' })).toBeNull(); // no silent dev key in production
    expect(encryptionKey({ NODE_ENV: 'production', LM_ENCRYPTION_KEY: 'a'.repeat(64) })).toHaveLength(32);
    expect(encryptionKey({ NODE_ENV: 'production', LM_ENCRYPTION_KEY: 'short' })).toBeNull();
  });
});

describe('webhooks: admin API', () => {
  it('is for managers only and shows the secret once, stored encrypted', async () => {
    const { sales, boss, db, mk, hook } = await world(); const a = await mk('Acme');
    expect((await sales.get(`/api/admin/lm/workspaces/${a.id}/webhooks`)).status).toBe(403);
    expect((await sales.post(`/api/admin/lm/workspaces/${a.id}/webhooks`).set(O).send({ url: 'https://x.example.com' })).status).toBe(403);
    const h = await hook(a.id); expect(h.signingSecret).toMatch(/^whsec_/);
    expect((await db.query('SELECT signing_secret_enc FROM lm_webhooks WHERE id = $1', [h.id])).rows[0].signing_secret_enc).not.toContain(h.signingSecret);
    const list = JSON.stringify((await boss.get(`/api/admin/lm/workspaces/${a.id}/webhooks`)).body);
    expect(list).not.toContain(h.signingSecret); expect(list).not.toContain('signing_secret');
  });
  it('refuses unsafe addresses, unknown events, and a sixth webhook', async () => {
    const { boss, mk, hook } = await world(); const a = await mk('Acme'); const url = `/api/admin/lm/workspaces/${a.id}/webhooks`;
    for (const u of ['http://x.example.com', 'https://localhost/x', 'https://169.254.169.254/latest']) expect((await boss.post(url).set(O).send({ url: u })).status, u).toBe(400);
    expect((await boss.post(url).set(O).send({ url: 'https://x.example.com', events: ['lead.deleted'] })).status).toBe(400);
    for (let i = 0; i < 5; i++) await hook(a.id, ['lead.created'], `https://h${i}.example.com/x`);
    expect((await boss.post(url).set(O).send({ url: 'https://six.example.com' })).status).toBe(400);
  });
  it('sends a signed test event and reports the result; edits and deletes stay inside the workspace', async () => {
    const { boss, ff, mk, hook } = await world(); const a = await mk('Acme'); const b = await mk('Globex'); const h = await hook(a.id);
    const t = await boss.post(`/api/admin/lm/workspaces/${a.id}/webhooks/${h.id}/test`).set(O).send({});
    expect(t.body).toMatchObject({ outcome: 'delivered', httpStatus: 200 });
    const c = ff.calls[0]; const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(c.headers['X-JDLM-Signature'])!;
    expect(m[2]).toBe(createHmac('sha256', h.signingSecret).update(`${m[1]}.${c.body}`).digest('hex')); expect(m[2]).toBe(sign(h.signingSecret, Number(m[1]), c.body));
    expect(c.headers['X-JDLM-Event']).toBe('webhook.test'); expect(JSON.parse(c.body).event).toBe('webhook.test');
    ff.set(500); expect((await boss.post(`/api/admin/lm/workspaces/${a.id}/webhooks/${h.id}/test`).set(O).send({})).body).toMatchObject({ outcome: 'retry', httpStatus: 500 });
    expect((await boss.patch(`/api/admin/lm/workspaces/${b.id}/webhooks/${h.id}`).set(O).send({ isActive: false })).status).toBe(404); // via the wrong workspace
    expect((await boss.delete(`/api/admin/lm/workspaces/${b.id}/webhooks/${h.id}`).set(O)).status).toBe(404);
    expect((await boss.get(`/api/admin/lm/workspaces/${b.id}/webhooks/${h.id}/deliveries`)).status).toBe(404);
    expect((await boss.get(`/api/admin/lm/workspaces/${a.id}/webhooks/${h.id}/deliveries`)).body.deliveries.length).toBe(2);
    expect((await boss.delete(`/api/admin/lm/workspaces/${a.id}/webhooks/${h.id}`).set(O)).status).toBe(200);
  });
});

describe('webhooks: events and delivery', () => {
  it('queues lead.created only for subscribed hooks in the same workspace, then delivers the lead', async () => {
    const { db, ff, mk, hook, intake, deps } = await world(); const a = await mk('Acme'); const b = await mk('Globex');
    await hook(a.id, ['lead.created'], 'https://a.example.com/in'); await hook(a.id, ['lead.stage_changed'], 'https://a-stage.example.com/in'); await hook(b.id, ['lead.created'], 'https://b.example.com/in');
    const r = await intake(a.key, { name: 'Asha', email: 'asha@x.com', message: 'Quote please' }); expect(r.status).toBe(201);
    const q = (await db.query(`SELECT d.workspace_id, w.url FROM lm_webhook_deliveries d JOIN lm_webhooks w ON w.id = d.webhook_id`)).rows;
    expect(q.map((r: any) => ({ workspace_id: Number(r.workspace_id), url: r.url }))).toEqual([{ workspace_id: a.id, url: 'https://a.example.com/in' }]);
    expect(await deliverDue(db, { ...deps, now: () => hours(1) })).toBe(1);
    expect(ff.calls.map((c) => c.url)).toEqual(['https://a.example.com/in']);
    const body = JSON.parse(ff.calls[0].body); expect(body).toMatchObject({ event: 'lead.created', data: { id: r.body.id, name: 'Asha', email: 'asha@x.com', stage: { key: 'new' } } });
    expect(JSON.stringify(body)).not.toMatch(/workspace_id|dedupe|ip_hash|assigned/);
    expect(await deliverDue(db, { ...deps, now: () => hours(2) })).toBe(0); // delivered once only
  });
  it('queues lead.stage_changed from both the staff and the client portal', async () => {
    const { db, boss, mk, hook, intake, agent } = await world(); const a = await mk('Acme'); await hook(a.id, ['lead.stage_changed']);
    const id = (await intake(a.key, { name: 'Asha', email: 'asha@x.com' })).body.id;
    const st = async (k: string) => Number((await db.query(`SELECT id FROM lm_stages WHERE workspace_id = $1 AND key = $2`, [a.id, k])).rows[0].id);
    await boss.patch(`/api/admin/lm/workspaces/${a.id}/leads/${id}`).set(O).send({ stageId: await st('contacted') });
    await addUser(db, { email: 'owner@acme.test', userType: 'client' });
    const uid = (await db.query(`SELECT id FROM users WHERE email = 'owner@acme.test'`)).rows[0].id; await db.query('INSERT INTO client_users (user_id, client_id) VALUES ($1,$2)', [uid, a.clientId]);
    const c = agent(); await c.post('/api/auth/login').set(O).send({ email: 'owner@acme.test', password: 'CorrectHorse42!' });
    expect((await c.patch(`/api/portal/lm/leads/${id}`).set(O).send({ stageId: await st('qualified') })).status).toBe(200);
    const ev = (await db.query(`SELECT payload FROM lm_webhook_deliveries ORDER BY id`)).rows.map((r: any) => r.payload.data.stage.key);
    expect(ev).toEqual(['contacted', 'qualified']);
    await boss.patch(`/api/admin/lm/workspaces/${a.id}/leads/${id}`).set(O).send({ priority: 'high' }); // no stage change: no event
    expect((await db.query('SELECT count(*)::int AS n FROM lm_webhook_deliveries')).rows[0].n).toBe(2);
  });
  it('retries with growing delays, gives up after six attempts, and turns a failing hook off after ten failures', async () => {
    const { db, ff, mk, hook, intake, deps } = await world(); const a = await mk('Acme'); const h = await hook(a.id, ['lead.created']); ff.set(503);
    await intake(a.key, { name: 'One', email: 'one@x.com' });
    const row = async () => (await db.query('SELECT outcome, attempt, next_attempt_at FROM lm_webhook_deliveries ORDER BY id LIMIT 1')).rows[0];
    let t = 1; const gaps = [];
    for (let i = 0; i < 6; i++) { await deliverDue(db, { ...deps, now: () => hours(t) }); const r = await row(); if (r.next_attempt_at) gaps.push(Math.round((new Date(r.next_attempt_at).getTime() - hours(t).getTime()) / 60000)); t += 10; }
    expect(gaps).toEqual([1, 5, 30, 120, 360]); expect((await row()).outcome).toBe('failed'); expect((await row()).attempt).toBe(7);
    // total failures so far: 6. Four more failing deliveries reach ten consecutive failures.
    for (let i = 0; i < 4; i++) { const id = (await queueEvent(db, a.id, 'lead.created', { id: 100 + i }))[0]; for (let k = 0; k < 7; k++) await attemptDelivery(db, id, { ...deps, now: () => hours(t) }).catch(() => 0); }
    const hk = (await db.query('SELECT is_active, disabled_reason FROM lm_webhooks WHERE id = $1', [h.id])).rows[0]; expect(hk.is_active).toBe(false); expect(hk.disabled_reason).toMatch(/repeated failures/);
    expect(await queueEvent(db, a.id, 'lead.created', { id: 1 })).toEqual([]); // off means nothing queued
  });
  it('resets the failure count on success, and does not follow redirects', async () => {
    const { db, ff, mk, hook, intake, deps } = await world(); const a = await mk('Acme'); const h = await hook(a.id, ['lead.created']);
    ff.set(302); await intake(a.key, { name: 'One', email: 'one@x.com' });
    await deliverDue(db, { ...deps, now: () => hours(1) });
    expect((await db.query('SELECT error FROM lm_webhook_deliveries')).rows[0].error).toBe('HTTP 302');
    expect((await db.query('SELECT consecutive_failures AS n FROM lm_webhooks WHERE id = $1', [h.id])).rows[0].n).toBe(1);
    ff.set(200); await deliverDue(db, { ...deps, now: () => hours(2) });
    expect((await db.query('SELECT consecutive_failures AS n FROM lm_webhooks WHERE id = $1', [h.id])).rows[0].n).toBe(0);
  });
  it('re-checks the address at delivery time (DNS pointing at a private address is refused) and needs the signing key', async () => {
    const { db, ff, mk, hook, intake } = await world(); const a = await mk('Acme'); await hook(a.id, ['lead.created']); await intake(a.key, { name: 'One', email: 'one@x.com' });
    await deliverDue(db, { fetchImpl: ff.impl, resolve: async () => ['10.0.0.5'], now: () => hours(1) });
    expect(ff.calls.length).toBe(0); expect((await db.query('SELECT error FROM lm_webhook_deliveries')).rows[0].error).toMatch(/not publicly reachable/);
    await deliverDue(db, { fetchImpl: ff.impl, resolve: PUBLIC_IP, key: null, now: () => hours(10) });
    expect(ff.calls.length).toBe(0); expect((await db.query('SELECT error FROM lm_webhook_deliveries')).rows[0].error).toMatch(/signing key/);
  });
});

describe('email notifications and reminders', () => {
  it('validates recipients and queues one new-lead email per recipient, without duplicates or header injection', async () => {
    const { boss, db, mk, intake } = await world(); const a = await mk('Acme');
    const p = (b: object) => boss.patch(`/api/admin/lm/workspaces/${a.id}`).set(O).send(b);
    expect((await p({ notifyEmails: ['not-an-email'] })).status).toBe(400); expect((await p({ notifyEmails: Array.from({ length: 6 }, (_, i) => `u${i}@x.com`) })).status).toBe(400);
    expect((await p({ notifyEmails: ['Owner@Acme.com', 'owner@acme.com', 'sales@acme.com'] })).status).toBe(200);
    expect((await boss.get(`/api/admin/lm/workspaces/${a.id}/settings`)).body.notifyEmails).toEqual(['owner@acme.com', 'sales@acme.com']);
    await intake(a.key, { name: 'Asha\r\nBcc: evil@x.com', email: 'asha@x.com', message: 'Hi' });
    const rows = (await db.query(`SELECT to_email, subject, kind FROM lm_outbox ORDER BY to_email`)).rows;
    expect(rows.map((r: any) => r.to_email)).toEqual(['owner@acme.com', 'sales@acme.com']); expect(rows[0].kind).toBe('new_lead');
    expect(rows[0].subject).not.toMatch(/[\r\n]/);
    await intake(a.key, { name: 'Asha again', email: 'asha@x.com' }); // duplicate lead: no new emails
    expect((await db.query('SELECT count(*)::int AS n FROM lm_outbox')).rows[0].n).toBe(2);
  });
  it('queues no email when no recipients are set, and none for a suspended workspace', async () => {
    const { boss, db, mk, intake } = await world(); const a = await mk('Acme'); await intake(a.key, { name: 'Asha', email: 'asha@x.com' });
    expect((await db.query('SELECT count(*)::int AS n FROM lm_outbox')).rows[0].n).toBe(0);
    await boss.patch(`/api/admin/lm/workspaces/${a.id}`).set(O).send({ notifyEmails: ['o@acme.com'] });
    const id = (await intake(a.key, { name: 'Two', email: 'two@x.com' })).body.id;
    await db.query('UPDATE lm_leads SET next_follow_up = now() - interval \'1 hour\' WHERE id = $1', [id]);
    await boss.patch(`/api/admin/lm/workspaces/${a.id}`).set(O).send({ status: 'suspended' });
    await db.query('DELETE FROM lm_outbox');
    expect(await queueScheduled(db, hours(1))).toEqual({ followUps: 0, stale: 0 });
  });
  it('sends one follow-up reminder per scheduled time, again if rescheduled, and one stale alert per lead (not for won or lost)', async () => {
    const { boss, db, mk, intake } = await world(); const a = await mk('Acme'); await boss.patch(`/api/admin/lm/workspaces/${a.id}`).set(O).send({ notifyEmails: ['o@acme.com'] });
    const id = (await intake(a.key, { name: 'Asha', email: 'asha@x.com' })).body.id; await db.query('DELETE FROM lm_outbox');
    await db.query(`UPDATE lm_leads SET next_follow_up = now() + interval '1 hour' WHERE id = $1`, [id]);
    expect(await queueScheduled(db, new Date())).toEqual({ followUps: 0, stale: 0 }); // not due yet
    expect(await queueScheduled(db, hours(2))).toEqual({ followUps: 1, stale: 0 });
    expect(await queueScheduled(db, hours(3))).toEqual({ followUps: 0, stale: 0 }); // already reminded
    await db.query(`UPDATE lm_leads SET next_follow_up = now() + interval '5 hours' WHERE id = $1`, [id]);
    expect(await queueScheduled(db, hours(6))).toEqual({ followUps: 1, stale: 0 }); // rescheduled: reminded again
    expect((await db.query(`SELECT count(*)::int AS n FROM lm_outbox WHERE kind = 'follow_up_due'`)).rows[0].n).toBe(2);
    await db.query(`UPDATE lm_leads SET updated_at = now() - interval '4 days' WHERE id = $1`, [id]);
    expect(await queueScheduled(db, new Date())).toEqual({ followUps: 0, stale: 1 }); expect(await queueScheduled(db, new Date())).toEqual({ followUps: 0, stale: 0 });
    const won = (await intake(a.key, { name: 'Won', email: 'won@x.com' })).body.id;
    await db.query(`UPDATE lm_leads SET stage_id = (SELECT id FROM lm_stages WHERE workspace_id = $1 AND key = 'won'), updated_at = now() - interval '9 days' WHERE id = $2`, [a.id, won]);
    expect((await queueScheduled(db, new Date())).stale).toBe(0);
  });
  it('sends nothing without a provider, sends and marks sent with one, retries failures, and expires old mail', async () => {
    const { boss, db, mk, intake } = await world(); const a = await mk('Acme'); await boss.patch(`/api/admin/lm/workspaces/${a.id}`).set(O).send({ notifyEmails: ['o@acme.com'] });
    await intake(a.key, { name: 'Asha', email: 'asha@x.com' });
    expect(await sendOutbox(db, null, hours(1))).toEqual({ sent: 0, failed: 0 }); expect((await db.query(`SELECT status FROM lm_outbox`)).rows[0].status).toBe('pending');
    const sent: string[] = []; const ok = { async send(to: string, s: string) { sent.push(`${to}|${s}`); } };
    expect(await sendOutbox(db, ok, hours(1))).toEqual({ sent: 1, failed: 0 }); expect(sent[0]).toMatch(/^o@acme.com\|New lead: Asha/);
    expect(await sendOutbox(db, ok, hours(2))).toEqual({ sent: 0, failed: 0 }); // never sent twice
    await intake(a.key, { name: 'Bee', email: 'bee@x.com' }); const bad = { async send() { throw new Error('smtp down'); } };
    let t = 10; for (let i = 0; i < 5; i++) { await sendOutbox(db, bad, hours(t)); t += 1; }
    expect((await db.query(`SELECT status, attempts, last_error FROM lm_outbox WHERE status <> 'sent'`)).rows[0]).toMatchObject({ status: 'failed', attempts: 5, last_error: 'smtp down' });
    await intake(a.key, { name: 'Cee', email: 'cee@x.com' }); await sendOutbox(db, null, hours(24 * 8));
    expect((await db.query(`SELECT count(*)::int AS n FROM lm_outbox WHERE status = 'expired'`)).rows[0].n).toBe(1);
  });
});
