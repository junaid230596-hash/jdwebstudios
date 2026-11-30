import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN };

async function world() {
  const w = await setup();
  await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] });
  await addUser(w.db, { email: 'sales@example.com', roles: ['sales'] });
  const boss = (await w.login('boss@example.com')).a;
  const sales = (await w.login('sales@example.com')).a;
  return { ...w, boss, sales };
}

describe('group management: access control', () => {
  it('refuses anonymous callers on every group route', async () => {
    const { app } = await world();
    for (const p of ['overview', 'workforce', 'assignments', 'goals', 'approvals'])
      expect((await request(app).get(`/api/admin/group/${p}`)).status, p).toBe(401);
  });
  it('refuses sales staff on every group route', async () => {
    const { sales } = await world();
    for (const p of ['overview', 'workforce', 'assignments', 'goals', 'approvals'])
      expect((await sales.get(`/api/admin/group/${p}`)).status, p).toBe(403);
    expect((await sales.post('/api/admin/group/workforce').set(O).send({ displayName: 'Nope', workerType: 'human' })).status).toBe(403);
    expect((await sales.post('/api/admin/group/approvals').set(O).send({ requestType: 'spend', title: 'Nope', details: 'Nope nope' })).status).toBe(403);
  });
  it('lets the founder read the overview and says positions are not hired staff', async () => {
    const { boss } = await world();
    const r = await boss.get('/api/admin/group/overview');
    expect(r.status).toBe(200);
    expect(r.body.organization.name).toBeTruthy();
    expect(r.body.units.length).toBeGreaterThan(0);
    expect(r.body.note).toMatch(/do not represent hired employees/i);
    expect(r.body.workforce).toEqual([]); // no fake staff seeded
  });
});

describe('group management: workforce and AI assignments', () => {
  it('validates worker types and records an audit entry', async () => {
    const { boss, db } = await world();
    expect((await boss.post('/api/admin/group/workforce').set(O).send({ displayName: 'AI Helper', workerType: 'ai' })).status).toBe(400); // provider required
    expect((await boss.post('/api/admin/group/workforce').set(O).send({ displayName: 'Person', workerType: 'human', provider: 'openai' })).status).toBe(400);
    const ai = await boss.post('/api/admin/group/workforce').set(O).send({ displayName: 'AI Helper', workerType: 'ai', provider: 'anthropic', modelName: 'claude' });
    expect(ai.status).toBe(201);
    expect(ai.body.status).toBe('planned');
    expect((await db.query(`SELECT 1 FROM audit_logs WHERE action = 'group.workforce_profile_created'`)).rows.length).toBe(1);
  });
  it('creates assignments as records only, with safe default restrictions, and records who activated them', async () => {
    const { boss, db } = await world();
    const human = await boss.post('/api/admin/group/workforce').set(O).send({ displayName: 'Person', workerType: 'human' });
    expect((await boss.post('/api/admin/group/assignments').set(O).send({ workforceProfileId: human.body.id, assignmentName: 'X' + 'Y' })).status).toBe(400); // human, not AI
    const ai = await boss.post('/api/admin/group/workforce').set(O).send({ displayName: 'AI Helper', workerType: 'ai', provider: 'anthropic' });
    const a = await boss.post('/api/admin/group/assignments').set(O).send({ workforceProfileId: ai.body.id, assignmentName: 'Draft reports' });
    expect(a.status).toBe(201);
    const row = (await db.query('SELECT status, restricted_actions FROM ai_worker_assignments WHERE id = $1', [a.body.id])).rows[0];
    expect(row.status).toBe('planned');
    expect(row.restricted_actions).toEqual(expect.arrayContaining(['spend_money', 'send_external_messages', 'publish_content', 'deploy_production']));
    expect((await boss.patch(`/api/admin/group/assignments/${a.body.id}/status`).set(O).send({ status: 'active' })).status).toBe(200);
    expect((await db.query('SELECT approved_by FROM ai_worker_assignments WHERE id = $1', [a.body.id])).rows[0].approved_by).toBeTruthy();
    expect((await boss.patch(`/api/admin/group/assignments/9999/status`).set(O).send({ status: 'paused' })).status).toBe(404);
  });
});

describe('group management: goals and approvals', () => {
  it('rejects goals that end before they start and unknown fields', async () => {
    const { boss } = await world();
    expect((await boss.post('/api/admin/group/goals').set(O).send({ title: 'Grow', startsOn: '2026-12-10', dueOn: '2026-12-01' })).status).toBe(400);
    expect((await boss.post('/api/admin/group/goals').set(O).send({ title: 'Grow', hack: 1 })).status).toBe(400);
    const g = await boss.post('/api/admin/group/goals').set(O).send({ title: 'Grow leads', targetValue: 50, unitLabel: 'leads' });
    expect(g.status).toBe(201);
    expect((await boss.patch(`/api/admin/group/goals/${g.body.id}`).set(O).send({ currentValue: 5, status: 'active' })).status).toBe(200);
    expect((await boss.patch(`/api/admin/group/goals/${g.body.id}`).set(O).send({})).status).toBe(400);
  });
  it('decides an approval exactly once and does not perform the action itself', async () => {
    const { boss, db } = await world();
    const a = await boss.post('/api/admin/group/approvals').set(O).send({ requestType: 'spend', title: 'Buy domain', details: 'Annual domain renewal', amountPaise: 99900 });
    expect(a.status).toBe(201);
    expect(a.body.status).toBe('pending');
    const d = await boss.patch(`/api/admin/group/approvals/${a.body.id}/decision`).set(O).send({ decision: 'approved', note: 'ok' });
    expect(d.status).toBe(200);
    expect(d.body.note).toMatch(/separately/i);
    expect((await boss.patch(`/api/admin/group/approvals/${a.body.id}/decision`).set(O).send({ decision: 'rejected' })).status).toBe(409);
    expect((await db.query('SELECT status FROM approval_requests WHERE id = $1', [a.body.id])).rows[0].status).toBe('approved');
  });
  it('rejects state-changing calls without a trusted Origin', async () => {
    const { boss } = await world();
    const r = await boss.post('/api/admin/group/goals').send({ title: 'No origin' });
    expect([400, 403]).toContain(r.status);
  });
});
