// These tests only mean something on a real PostgreSQL server (run tests/e2e/run-real-postgres.sh); in-memory they are skipped.
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';
import { deliverDue } from '../src/lm/webhooks.js';
import { queueScheduled, sendOutbox } from '../src/lm/notify.js';

const real = !!process.env.TEST_DATABASE_URL; const O = { Origin: ORIGIN };
const hours = (n: number) => new Date(Date.now() + n * 3600_000);

async function world() {
  const calls: string[] = [];
  const fetchImpl = (async (_u: URL, init: RequestInit) => { await new Promise((r) => setTimeout(r, 15)); calls.push(JSON.parse(String(init.body)).id); return { status: 200 } as Response; }) as unknown as typeof fetch;
  const w = await setup(1000, 1000, { globalLimit: 100000, intakeLimit: 100000, lmDeliver: { fetchImpl, resolve: async () => ['93.184.216.34'] } });
  await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] }); const boss = (await w.login('boss@example.com')).a;
  const clientId = (await boss.post('/api/admin/clients').set(O).send({ name: 'Acme' })).body.id;
  const ws = (await boss.post('/api/admin/lm/workspaces').set(O).send({ clientId, name: 'Acme', slug: 'acme' })).body.id as number;
  const key = (await boss.post(`/api/admin/lm/workspaces/${ws}/credentials`).set(O).send({ label: 'Site' })).body.key as string;
  const send = (b: object) => request(w.app).post('/api/lm/intake').set('Authorization', `Bearer ${key}`).send(b);
  return { ...w, boss, ws, key, send, calls, fetchImpl };
}

describe.skipIf(!real)('real PostgreSQL: several workers and simultaneous requests', () => {
  it('delivers each webhook exactly once when four workers run at the same time', async () => {
    const { db, boss, ws, calls, fetchImpl } = await world();
    await boss.post(`/api/admin/lm/workspaces/${ws}/webhooks`).set(O).send({ url: 'https://hooks.example.com/in', events: ['lead.created'] });
    for (let i = 0; i < 40; i++) await db.query(`INSERT INTO lm_webhook_deliveries (workspace_id, webhook_id, event, outcome, payload, next_attempt_at) SELECT $1, id, 'lead.created', 'pending', '{"event":"lead.created","data":{}}'::jsonb, now() FROM lm_webhooks WHERE workspace_id = $1`, [ws]);
    const deps = { fetchImpl, resolve: async () => ['93.184.216.34'], now: () => hours(1) };
    const done = await Promise.all([deliverDue(db, deps, 15), deliverDue(db, deps, 15), deliverDue(db, deps, 15), deliverDue(db, deps, 15)]);
    expect(done.reduce((a, b) => a + b, 0)).toBe(calls.length);
    await deliverDue(db, deps, 100); // pick up anything the first round left
    expect(calls.length).toBe(40); expect(new Set(calls).size).toBe(40); // every delivery sent once, none twice
    expect((await db.query(`SELECT count(*)::int AS n FROM lm_webhook_deliveries WHERE outcome = 'delivered'`)).rows[0].n).toBe(40);
  });
  it('sends each queued email exactly once when four workers run at the same time', async () => {
    const { db, ws } = await world(); const sent: string[] = []; const sender = { async send(to: string, s: string) { await new Promise((r) => setTimeout(r, 10)); sent.push(`${to}|${s}`); } };
    const lead = (await db.query(`INSERT INTO lm_leads (workspace_id, stage_id, name, email) SELECT $1, id, 'L', 'l@x.com' FROM lm_stages WHERE workspace_id = $1 AND key = 'new' RETURNING id`, [ws])).rows[0].id;
    for (let i = 0; i < 40; i++) await db.query(`INSERT INTO lm_outbox (workspace_id, lead_id, kind, to_email, subject, body, dedupe_key) VALUES ($1,$2,'new_lead',$3,$4,'b',$5)`, [ws, lead, `u${i}@x.com`, `S${i}`, `k${i}`]);
    await Promise.all([sendOutbox(db, sender, hours(1), 15), sendOutbox(db, sender, hours(1), 15), sendOutbox(db, sender, hours(1), 15), sendOutbox(db, sender, hours(1), 15)]);
    await sendOutbox(db, sender, hours(1), 100);
    expect(sent.length).toBe(40); expect(new Set(sent).size).toBe(40);
  });
  it('queues a follow-up reminder once even if two schedulers run together', async () => {
    const { db, boss, ws, key, send } = await world(); await boss.patch(`/api/admin/lm/workspaces/${ws}`).set(O).send({ notifyEmails: ['o@acme.com'] });
    const id = (await send({ name: 'Asha', email: 'asha@x.com' })).body.id; await db.query('DELETE FROM lm_outbox');
    await db.query(`UPDATE lm_leads SET next_follow_up = now() - interval '1 hour' WHERE id = $1`, [id]); void key;
    await Promise.all([queueScheduled(db, hours(1)), queueScheduled(db, hours(1)), queueScheduled(db, hours(1))]);
    expect((await db.query(`SELECT count(*)::int AS n FROM lm_outbox WHERE kind = 'follow_up_due'`)).rows[0].n).toBe(1);
  });
  it('creates only one lead when the same submission (same external id) arrives ten times at once', async () => {
    const { db, send } = await world();
    const rs = await Promise.all(Array.from({ length: 10 }, () => send({ name: 'Asha', email: 'asha@x.com', externalId: 'order-7' })));
    expect(rs.every((r) => r.status === 201 || r.status === 200)).toBe(true);
    expect((await db.query('SELECT count(*)::int AS n FROM lm_leads')).rows[0].n).toBe(1);
  });
  it('creates only one lead when the same person submits twice at the same moment (no external id)', async () => {
    const { db, send } = await world();
    const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => send({ name: 'Asha', email: 'same@x.com', message: `try ${i}` })));
    expect(rs.every((r) => r.status === 201 || r.status === 200)).toBe(true);
    expect((await db.query('SELECT count(*)::int AS n FROM lm_leads')).rows[0].n).toBe(1);
  });
});
