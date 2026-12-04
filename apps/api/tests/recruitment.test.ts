import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN };
async function world() {
  const w = await setup(1000, 1000, { globalLimit: 100000 });
  await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] }); await addUser(w.db, { email: 'sales@example.com', roles: ['sales'] });
  await addUser(w.db, { email: 'client@example.com', userType: 'client' });
  const as = async (e: string) => (await w.login(`${e}@example.com`)).a; const boss = await as('boss');
  const opening = async (b: object = {}) => (await boss.post('/api/admin/recruitment/openings').set(O).send({ title: 'Frontend developer', status: 'open', ...b })).body.id;
  const cand = (openingId: number, b: object = {}) => boss.post('/api/admin/recruitment/candidates').set(O).send({ openingId, fullName: 'Asha Verma', email: 'asha@example.com', consentRecorded: true, ...b });
  const stage = (id: number, s: string) => boss.post(`/api/admin/recruitment/candidates/${id}/stage`).set(O).send({ stage: s });
  return { ...w, boss, sales: await as('sales'), client: await as('client'), opening, cand, stage };
}

describe('recruitment', () => {
  it('is founder-only: other staff and clients cannot see openings or candidates, and nobody is unauthenticated', async () => {
    const { app, sales, client, boss, opening, cand } = await world();
    for (const p of ['/openings', '/candidates', '/options']) { expect((await request(app).get(`/api/admin/recruitment${p}`)).status).toBe(401); expect((await sales.get(`/api/admin/recruitment${p}`)).status).toBe(403); expect((await client.get(`/api/admin/recruitment${p}`)).status).toBe(403); }
    expect((await sales.post('/api/admin/recruitment/openings').set(O).send({ title: 'Hack' })).status).toBe(403);
    const o = await opening(); const c = (await cand(o)).body.id; expect((await sales.get(`/api/admin/recruitment/candidates/${c}`)).status).toBe(403); expect((await boss.get(`/api/admin/recruitment/candidates/${c}`)).status).toBe(200);
  });
  it('creates openings with validated department and position, and updates them', async () => {
    const { boss, opening } = await world();
    expect((await boss.post('/api/admin/recruitment/openings').set(O).send({ title: 'X Role', departmentId: 99999 })).status).toBe(400); expect((await boss.post('/api/admin/recruitment/openings').set(O).send({ title: 'X Role', headcount: 0 })).status).toBe(400);
    const o = await opening({ headcount: 2 }); expect((await boss.patch(`/api/admin/recruitment/openings/${o}`).set(O).send({ status: 'on_hold' })).status).toBe(200); expect((await boss.patch(`/api/admin/recruitment/openings/${o}`).set(O).send({ id: 3 })).status).toBe(400);
    expect((await boss.get('/api/admin/recruitment/openings')).body.openings[0]).toMatchObject({ status: 'on_hold', headcount: 2 });
    expect((await boss.patch('/api/admin/recruitment/openings/9999').set(O).send({ status: 'open' })).status).toBe(404);
  });
  it('requires consent, rejects duplicates and bad details, and refuses closed openings', async () => {
    const { boss, opening, cand } = await world(); const o = await opening();
    expect((await cand(o, { consentRecorded: false })).status).toBe(400); expect((await cand(o, { email: 'nope' })).status).toBe(400); expect((await cand(o, { phone: 'call me' })).status).toBe(400); expect((await cand(99999)).status).toBe(400);
    expect((await cand(o)).status).toBe(201); expect((await cand(o, { email: 'ASHA@example.com', fullName: 'Same Person' })).status).toBe(409);
    await boss.patch(`/api/admin/recruitment/openings/${o}`).set(O).send({ status: 'closed' }); expect((await cand(o, { email: 'new@example.com' })).status).toBe(400);
  });
  it('moves candidates through stages with history, and blocks hired via the stage route', async () => {
    const { boss, opening, cand, stage } = await world(); const id = (await cand(await opening())).body.id;
    expect((await stage(id, 'screening')).status).toBe(200); expect((await stage(id, 'screening')).status).toBe(409); expect((await stage(id, 'hired')).status).toBe(400); expect((await stage(id, 'banana')).status).toBe(400);
    await stage(id, 'rejected'); expect((await stage(id, 'applied')).status).toBe(200);
    const h = (await boss.get(`/api/admin/recruitment/candidates/${id}`)).body.history; expect(h.map((x: any) => x.to)).toEqual(['applied', 'rejected', 'screening', 'applied']);
  });
  it('hires only from the Offer stage, creating a PLANNED profile and checklist, never a login, and fills the opening', async () => {
    const { boss, db, opening, cand, stage } = await world(); const o = await opening({ headcount: 1 }); const id = (await cand(o)).body.id; const users = (await db.query('SELECT count(*)::int AS n FROM users')).rows[0].n;
    expect((await boss.post(`/api/admin/recruitment/candidates/${id}/hire`).set(O).send({})).status).toBe(400); await stage(id, 'offer');
    const h = await boss.post(`/api/admin/recruitment/candidates/${id}/hire`).set(O).send({}); expect(h.status).toBe(201);
    const w = (await db.query('SELECT * FROM workforce_profiles WHERE id = $1', [h.body.workforceProfileId])).rows[0]; expect(w).toMatchObject({ display_name: 'Asha Verma', worker_type: 'human', status: 'planned', user_id: null });
    expect((await db.query('SELECT count(*)::int AS n FROM users')).rows[0].n).toBe(users);
    const items = (await boss.get(`/api/admin/recruitment/onboarding/${h.body.workforceProfileId}`)).body.items; expect(items.length).toBeGreaterThanOrEqual(4); expect(items.every((x: any) => !x.isDone)).toBe(true);
    expect((await boss.patch(`/api/admin/recruitment/onboarding/items/${items[0].id}`).set(O).send({ isDone: true })).status).toBe(200);
    expect((await boss.get('/api/admin/recruitment/openings')).body.openings[0]).toMatchObject({ status: 'filled', hired: 1 });
    expect((await boss.post(`/api/admin/recruitment/candidates/${id}/hire`).set(O).send({})).status).toBe(409); expect((await stage(id, 'rejected')).status).toBe(409);
  });
  it('erases a non-hired candidate (logging only the id) but never a hired one', async () => {
    const { boss, db, opening, cand, stage } = await world(); const o = await opening({ headcount: 3 }); const a = (await cand(o)).body.id; const b = (await cand(o, { email: 'b@example.com', fullName: 'Hired Person' })).body.id;
    await stage(b, 'offer'); await boss.post(`/api/admin/recruitment/candidates/${b}/hire`).set(O).send({});
    expect((await boss.delete(`/api/admin/recruitment/candidates/${b}`).set(O)).status).toBe(409); expect((await boss.delete(`/api/admin/recruitment/candidates/${a}`).set(O)).status).toBe(200); expect((await boss.delete(`/api/admin/recruitment/candidates/${a}`).set(O)).status).toBe(404);
    const logs = JSON.stringify((await db.query(`SELECT meta, entity_id FROM audit_logs WHERE action LIKE 'recruitment.%'`)).rows); expect(logs).not.toContain('asha@example.com'); expect(logs).not.toContain('Asha');
  });
  it('searches candidates and rejects foreign origins', async () => {
    const { boss, opening, cand } = await world(); const o = await opening(); await cand(o); await cand(o, { email: 'raj@example.com', fullName: 'Raj Mehta' });
    expect((await boss.get('/api/admin/recruitment/candidates?q=raj')).body.candidates).toHaveLength(1); expect((await boss.get('/api/admin/recruitment/candidates?q=%25')).body.candidates).toHaveLength(0);
    expect((await boss.post('/api/admin/recruitment/openings').set({ Origin: 'https://evil.example' }).send({ title: 'Evil role' })).status).toBe(403);
  });
});
