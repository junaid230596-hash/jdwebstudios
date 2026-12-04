import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN };
async function world() {
  const w = await setup(1000, 1000, { globalLimit: 100000 });
  const bossId = await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] }); const salesId = await addUser(w.db, { email: 'sales@example.com', roles: ['sales'] });
  const boss = (await w.login('boss@example.com')).a; const sales = (await w.login('sales@example.com')).a;
  await w.db.query('DELETE FROM audit_logs'); // start from an empty log (signing in writes entries)
  const log = (action: string, at: string, o: { user?: string | null; entity?: string; entityId?: string; ip?: string; meta?: object } = {}) =>
    w.db.query('INSERT INTO audit_logs (user_id, action, entity, entity_id, ip, meta, created_at) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::timestamptz)', [o.user ?? null, action, o.entity ?? null, o.entityId ?? null, o.ip ?? null, JSON.stringify(o.meta ?? {}), at]);
  return { ...w, boss, sales, bossId, salesId, log };
}

describe('activity log viewer', () => {
  it('is for people with audit.read only', async () => {
    const { app, boss, sales } = await world();
    expect((await request(app).get('/api/admin/audit-logs')).status).toBe(401); expect((await sales.get('/api/admin/audit-logs')).status).toBe(403); expect((await sales.get('/api/admin/audit-logs/choices')).status).toBe(403);
    expect((await boss.get('/api/admin/audit-logs')).status).toBe(200); expect((await boss.get('/api/admin/audit-logs/choices')).status).toBe(200);
  });
  it('keeps the old response shape and adds paging, newest first', async () => {
    const { boss, log } = await world();
    for (let i = 0; i < 60; i++) await log('lead.created', `2026-11-${String(1 + (i % 27)).padStart(2, '0')}T10:00:00Z`, { entity: 'lead', entityId: String(i) });
    const p1 = (await boss.get('/api/admin/audit-logs?pageSize=25')).body; expect(Array.isArray(p1.logs)).toBe(true); expect(p1).toMatchObject({ total: 60, page: 1, pageSize: 25 }); expect(p1.logs.length).toBe(25);
    const p3 = (await boss.get('/api/admin/audit-logs?pageSize=25&page=3')).body; expect(p3.logs.length).toBe(10);
    const ids = [...p1.logs, ...(await boss.get('/api/admin/audit-logs?pageSize=25&page=2')).body.logs, ...p3.logs].map((l: any) => Number(l.id)); expect(new Set(ids).size).toBe(60); expect(ids).toEqual([...ids].sort((a, b) => b - a));
    expect((await boss.get('/api/admin/audit-logs?pageSize=5000')).body.pageSize).toBe(100); // capped
  });
  it('filters by Indian day (inclusive), action prefix, person, item and free text', async () => {
    const { boss, log, bossId, salesId } = await world();
    await log('lead.created', '2026-11-25T18:29:00Z', { user: bossId });                 // 25 Nov 23:59 IST: before
    await log('lead.converted', '2026-11-25T18:31:00Z', { user: bossId, entity: 'lead', entityId: '7', ip: '10.0.0.1' }); // 26 Nov 00:01 IST: first day
    await log('invoice.paid', '2026-11-28T18:29:00Z', { user: salesId, entity: 'invoice', entityId: '42' }); // 28 Nov 23:59 IST: last day
    await log('invoice.created', '2026-11-28T18:31:00Z', { user: salesId });             // 29 Nov 00:01 IST: after
    await log('leadmanager.export_downloaded', '2026-11-27T10:00:00Z', { user: null });  // no person (visitor or system)
    const names = async (qs: string) => (await boss.get(`/api/admin/audit-logs?${qs}`)).body.logs.map((l: any) => l.action).sort();
    expect(await names('from=2026-11-26&to=2026-11-28')).toEqual(['invoice.paid', 'leadmanager.export_downloaded', 'lead.converted'].sort());
    expect(await names('action=lead.')).toEqual(['lead.converted', 'lead.created']); expect(await names('action=LEAD')).toEqual(['lead.converted', 'lead.created', 'leadmanager.export_downloaded'].sort());
    expect(await names(`userId=${salesId}`)).toEqual(['invoice.created', 'invoice.paid']); expect(await names('entity=invoice')).toEqual(['invoice.paid']);
    expect(await names('q=boss@')).toEqual(['lead.converted', 'lead.created']); expect(await names('q=42')).toEqual(['invoice.paid']); expect(await names('q=nothing-matches-this')).toEqual([]);
    const row = (await boss.get('/api/admin/audit-logs?action=lead.converted')).body.logs[0]; expect(row).toMatchObject({ user_email: 'boss@example.com', entity: 'lead', entity_id: '7', ip: '10.0.0.1' });
  });
  it('treats wildcard characters and quotes as plain text and rejects bad input with a clear message', async () => {
    const { boss, log } = await world(); await log('lead.created', '2026-11-26T10:00:00Z'); await log('50%_off', '2026-11-26T10:00:00Z');
    expect((await boss.get('/api/admin/audit-logs?action=%25')).body.total).toBe(0); // "%" is not a wildcard
    expect((await boss.get("/api/admin/audit-logs?q=' OR 1=1 --")).body.total).toBe(0);
    expect((await boss.get('/api/admin/audit-logs?action=50%25_')).body.total).toBe(1);
    for (const bad of ['from=2026-13-45', 'to=yesterday', 'userId=not-a-uuid', 'from=2026-11-27&to=2026-11-01']) expect((await boss.get(`/api/admin/audit-logs?${bad}`)).status, bad).toBe(400);
  });
  it('offers filter choices from what was actually recorded and never shows keys or secrets', async () => {
    const { boss, log, bossId } = await world(); await log('lead.created', '2026-11-26T10:00:00Z', { user: bossId }); await log('lead.created', '2026-11-26T11:00:00Z', { user: bossId }); await log('invoice.paid', '2026-11-26T12:00:00Z');
    const c = (await boss.get('/api/admin/audit-logs/choices')).body; expect(c.actions).toEqual([{ action: 'invoice.paid', n: 1 }, { action: 'lead.created', n: 2 }]); expect(c.people).toEqual([{ id: bossId, email: 'boss@example.com', n: 2 }]);
    // Creating a Lead Manager key writes an entry; it must not contain the key.
    const clientId = (await boss.post('/api/admin/clients').set(O).send({ name: 'Acme' })).body.id;
    const ws = (await boss.post('/api/admin/lm/workspaces').set(O).send({ clientId, name: 'Acme', slug: 'acme' })).body.id;
    const key = (await boss.post(`/api/admin/lm/workspaces/${ws}/credentials`).set(O).send({ label: 'Site' })).body.key as string;
    const all = JSON.stringify((await boss.get('/api/admin/audit-logs?pageSize=100')).body); expect(all).toContain('leadmanager.credential_created'); expect(all).not.toContain(key.split('_')[2]); expect(all).not.toMatch(/password|secret_hash/i);
  });
});
