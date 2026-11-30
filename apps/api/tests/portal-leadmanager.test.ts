import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN };
async function world() {
  const w = await setup(1000, 1000, { globalLimit: 100000 });
  await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] });
  const boss = (await w.login('boss@example.com')).a;
  const mkClient = async (name: string, email: string, withWs = true) => {
    const clientId = (await boss.post('/api/admin/clients').set(O).send({ name })).body.id as number;
    const uid = await addUser(w.db, { email, userType: 'client' });
    await w.db.query('INSERT INTO client_users (user_id, client_id) VALUES ($1,$2)', [uid, clientId]);
    let ws = 0, key = '';
    if (withWs) {
      ws = (await boss.post('/api/admin/lm/workspaces').set(O).send({ clientId, name, slug: name.toLowerCase(), allowedOrigins: [] })).body.id;
      key = (await boss.post(`/api/admin/lm/workspaces/${ws}/credentials`).set(O).send({ label: 'Site' })).body.key;
    }
    return { clientId, ws, key, a: (await w.login(email)).a };
  };
  const intake = (key: string, b: object) => request(w.app).post('/api/lm/intake').set('Authorization', `Bearer ${key}`).send(b);
  return { ...w, boss, mkClient, intake };
}

describe('client portal: lead manager', () => {
  it('requires a client account; staff and anonymous are refused', async () => {
    const { app, boss, mkClient } = await world(); await mkClient('Acme', 'u@acme.com');
    expect((await request(app).get('/api/portal/lm/leads')).status).toBe(401);
    expect((await boss.get('/api/portal/lm/leads')).status).toBe(403);
  });
  it('shows a client only their own workspace and leads, and hides internal details', async () => {
    const { mkClient, intake } = await world();
    const acme = await mkClient('Acme', 'u@acme.com'); const globex = await mkClient('Globex', 'u@globex.com');
    await intake(acme.key, { name: 'Acme Lead', email: 'l@acme.com', message: 'hi' }); await intake(globex.key, { name: 'Globex Lead', email: 'l@globex.com' });
    const la = (await acme.a.get('/api/portal/lm/leads')).body; const lg = (await globex.a.get('/api/portal/lm/leads')).body;
    expect(la.leads.map((l: any) => l.name)).toEqual(['Acme Lead']); expect(lg.leads.map((l: any) => l.name)).toEqual(['Globex Lead']);
    const gId = lg.leads[0].id;
    expect((await acme.a.get(`/api/portal/lm/leads/${gId}`)).status).toBe(404);
    expect((await acme.a.patch(`/api/portal/lm/leads/${gId}`).set(O).send({ priority: 'urgent' })).status).toBe(404);
    expect((await acme.a.post(`/api/portal/lm/leads/${gId}/notes`).set(O).send({ body: 'snoop' })).status).toBe(404);
    const detail = (await acme.a.get(`/api/portal/lm/leads/${la.leads[0].id}`)).body;
    expect(JSON.stringify(detail)).not.toMatch(/assigned_to|dedupe_key|workspace_id|ip_hash/);
    const ws = (await acme.a.get('/api/portal/lm/workspace')).body;
    expect(ws.totals).toMatchObject({ total: 1, unread: 1 }); expect(ws.stages.length).toBe(8);
  });
  it('lets a client move a lead through their own stages, schedule follow-up and add notes; refuses other workspaces\' stages', async () => {
    const { db, mkClient, intake } = await world();
    const acme = await mkClient('Acme', 'u@acme.com'); const globex = await mkClient('Globex', 'u@globex.com');
    const id = (await intake(acme.key, { name: 'Asha', email: 'a@acme.com' })).body.id;
    const stages = (await acme.a.get('/api/portal/lm/workspace')).body.stages; const gStage = (await db.query(`SELECT id FROM lm_stages WHERE workspace_id = $1 AND key = 'won'`, [globex.ws])).rows[0].id;
    expect((await acme.a.patch(`/api/portal/lm/leads/${id}`).set(O).send({ stageId: Number(gStage) })).status).toBe(400);
    const contacted = stages.find((s: any) => s.key === 'contacted').id;
    expect((await acme.a.patch(`/api/portal/lm/leads/${id}`).set(O).send({ stageId: contacted, isRead: true, nextFollowUp: '2026-12-05T09:00:00+05:30' })).status).toBe(200);
    expect((await acme.a.post(`/api/portal/lm/leads/${id}/notes`).set(O).send({ body: 'Spoke on phone' })).status).toBe(201);
    const d = (await acme.a.get(`/api/portal/lm/leads/${id}`)).body;
    expect(d.lead.stage_name).toBe('Contacted'); expect(d.lead.is_read).toBe(true); expect(d.activities.map((a: any) => a.type).sort()).toEqual(['follow_up', 'note', 'stage_change']);
    expect((await acme.a.patch(`/api/portal/lm/leads/${id}`).set(O).send({ assignedTo: 'x', workspace_id: 9 })).status).toBe(400); // cannot set unknown fields
  });
  it('blocks writes when the workspace is suspended and answers gracefully when there is none', async () => {
    const { boss, mkClient, intake } = await world();
    const acme = await mkClient('Acme', 'u@acme.com'); const none = await mkClient('Nolead', 'u@none.com', false);
    expect((await none.a.get('/api/portal/lm/workspace')).body).toEqual({ workspace: null });
    expect((await none.a.get('/api/portal/lm/leads')).status).toBe(404);
    const id = (await intake(acme.key, { name: 'Asha', email: 'a@acme.com' })).body.id;
    await boss.patch(`/api/admin/lm/workspaces/${acme.ws}`).set(O).send({ status: 'suspended' });
    expect((await acme.a.patch(`/api/portal/lm/leads/${id}`).set(O).send({ priority: 'high' })).status).toBe(403);
    expect((await acme.a.get(`/api/portal/lm/leads/${id}`)).status).toBe(200);
  });
  it('shows integration details but never a key or secret', async () => {
    const { mkClient } = await world(); const acme = await mkClient('Acme', 'u@acme.com');
    const r = (await acme.a.get('/api/portal/lm/integration')).body;
    expect(r.endpoint).toMatch(/\/api\/lm\/intake$/); expect(r.credentials.length).toBe(1);
    expect(JSON.stringify(r)).not.toContain(acme.key); expect(JSON.stringify(r)).not.toContain('secret_hash');
  });
});
