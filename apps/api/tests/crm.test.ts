import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN };
async function world() {
  const w = await setup();
  await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] });
  await addUser(w.db, { email: 'sales@example.com', roles: ['sales'] });
  await addUser(w.db, { email: 'proj@example.com', roles: ['project_member'] });
  await addUser(w.db, { email: 'fin@example.com', roles: ['finance'] });
  const boss = (await w.login('boss@example.com')).a;
  const sales = (await w.login('sales@example.com')).a;
  return { ...w, boss, sales };
}
const newLead = { name: 'Ravi Shah', phone: '98765 43210', service: 'Business website', message: 'Called about a site', estimatedValue: 25000, nextFollowUp: '2020-01-01' };

describe('CRM access control (direct API calls)', () => {
  it('blocks anonymous callers on every CRM route', async () => {
    const { app } = await world();
    for (const path of ['/dashboard', '/leads', '/leads/1', '/leads/export.csv', '/clients', '/clients/1', '/pipeline/stages'])
      expect((await request(app).get(`/api/admin${path}`)).status, path).toBe(401);
    expect((await request(app).post('/api/admin/leads').set(O).send(newLead)).status).toBe(401);
  });
  it('enforces role permissions', async () => {
    const { login, sales, boss } = await world();
    const proj = (await login('proj@example.com')).a;
    const fin = (await login('fin@example.com')).a;
    expect((await proj.get('/api/admin/leads')).status).toBe(403);       // project members cannot see leads
    expect((await fin.get('/api/admin/leads')).status).toBe(403);
    expect((await fin.get('/api/admin/clients')).status).toBe(200);      // finance may read clients
    expect((await fin.post('/api/admin/clients').set(O).send({ name: 'Acme Ltd' })).status).toBe(403);
    expect((await sales.get('/api/admin/leads/export.csv')).status).toBe(403); // export is founder-only
    expect((await boss.get('/api/admin/leads/export.csv')).status).toBe(200);
  });
  it('blocks client accounts', async () => {
    const { db, login } = await world();
    await addUser(db, { email: 'client@example.com', userType: 'client' });
    const c = (await login('client@example.com')).a;
    expect((await c.get('/api/admin/leads')).status).toBe(403);
    expect((await c.get('/api/admin/clients')).status).toBe(403);
    expect((await c.get('/api/admin/dashboard')).status).toBe(403);
  });
});

describe('leads CRUD', () => {
  it('receives public website leads in the New lead stage and lists them', async () => {
    const { app, sales } = await world();
    const pub = await request(app).post('/api/leads').send({ name: 'Asha Mehta', email: 'asha@example.com', service: 'Landing page', message: 'Need a landing page please', consent: true, source: 'home' });
    expect(pub.status).toBe(201);
    const list = await sales.get('/api/admin/leads');
    expect(list.body.total).toBe(1);
    expect(list.body.leads[0]).toMatchObject({ name: 'Asha Mehta', source: 'home', stage: { key: 'new_lead' } });
  });
  it('creates, reads, edits and validates a manual lead', async () => {
    const { sales } = await world();
    const c = await sales.post('/api/admin/leads').set(O).send(newLead);
    expect(c.status).toBe(201);
    const id = c.body.id;
    const got = await sales.get(`/api/admin/leads/${id}`);
    expect(got.body.lead).toMatchObject({ name: 'Ravi Shah', estimatedValue: 25000, nextFollowUp: '2020-01-01', source: 'manual' });
    expect((await sales.patch(`/api/admin/leads/${id}`).set(O).send({ company: 'Shah Traders', estimatedValue: 30000.5 })).status).toBe(200);
    expect((await sales.get(`/api/admin/leads/${id}`)).body.lead).toMatchObject({ company: 'Shah Traders', estimatedValue: 30000.5 });
    expect((await sales.patch(`/api/admin/leads/${id}`).set(O).send({ estimatedValue: -5 })).status).toBe(400);
    expect((await sales.patch(`/api/admin/leads/${id}`).set(O).send({ nextFollowUp: '31/12/2026' })).status).toBe(400);
    expect((await sales.patch(`/api/admin/leads/${id}`).set(O).send({ stage_id: 6 })).status).toBe(400); // unknown fields rejected
    expect((await sales.patch(`/api/admin/leads/${id}`).set(O).send({ phone: '' , email: null })).status).toBe(400); // must keep a contact
    expect((await sales.post('/api/admin/leads').set(O).send({ name: 'No Contact', service: 'Other' })).status).toBe(400);
    expect((await sales.get('/api/admin/leads/99999')).status).toBe(404);
    expect((await sales.get('/api/admin/leads/abc')).status).toBe(404);
  });
  it('rejects an invalid assignee and accepts a real one', async () => {
    const { sales, db } = await world();
    const uid = (await db.query(`SELECT id FROM users WHERE email='sales@example.com'`)).rows[0].id;
    expect((await sales.post('/api/admin/leads').set(O).send({ ...newLead, assignedTo: '11111111-1111-1111-1111-111111111111' })).status).toBe(400);
    const ok = await sales.post('/api/admin/leads').set(O).send({ ...newLead, assignedTo: uid });
    expect(ok.status).toBe(201);
    expect((await sales.get(`/api/admin/leads/${ok.body.id}`)).body.lead.assignedName).toBe('Test User');
  });
  it('searches and filters (and treats % and _ literally)', async () => {
    const { sales } = await world();
    await sales.post('/api/admin/leads').set(O).send({ ...newLead, name: 'Alpha Stores' });
    await sales.post('/api/admin/leads').set(O).send({ ...newLead, name: 'Beta Clinic', nextFollowUp: '2999-01-01' });
    expect((await sales.get('/api/admin/leads?search=alpha')).body.total).toBe(1);
    expect((await sales.get('/api/admin/leads?search=%25')).body.total).toBe(0);
    expect((await sales.get('/api/admin/leads?followUp=due')).body.leads.map((l: any) => l.name)).toEqual(['Alpha Stores']);
    expect((await sales.get('/api/admin/leads?followUp=upcoming')).body.leads.map((l: any) => l.name)).toEqual(['Beta Clinic']);
    expect((await sales.get(`/api/admin/leads?search=${encodeURIComponent("x'; DROP TABLE leads;--")}`)).status).toBe(200);
    expect((await sales.get('/api/admin/leads?pageSize=1&page=2')).body.leads).toHaveLength(1);
  });
  it('moves stages, logs activity, adds notes, archives and restores', async () => {
    const { sales } = await world();
    const id = (await sales.post('/api/admin/leads').set(O).send(newLead)).body.id;
    expect((await sales.post(`/api/admin/leads/${id}/stage`).set(O).send({ stage: 'qualified' })).status).toBe(200);
    expect((await sales.post(`/api/admin/leads/${id}/stage`).set(O).send({ stage: 'nonsense' })).status).toBe(400);
    expect((await sales.post(`/api/admin/leads/${id}/notes`).set(O).send({ type: 'call', body: 'Spoke for 10 minutes' })).status).toBe(201);
    expect((await sales.post(`/api/admin/leads/${id}/notes`).set(O).send({ body: '' })).status).toBe(400);
    const d = (await sales.get(`/api/admin/leads/${id}`)).body;
    expect(d.lead.stage.key).toBe('qualified');
    expect(d.activities.map((a: any) => a.type)).toEqual(['call', 'stage_change']);
    expect((await sales.get('/api/admin/leads?stage=qualified')).body.total).toBe(1);
    expect((await sales.post(`/api/admin/leads/${id}/archive`).set(O)).status).toBe(200);
    expect((await sales.get('/api/admin/leads')).body.total).toBe(0);
    expect((await sales.get('/api/admin/leads?archived=1')).body.total).toBe(1);
    expect((await sales.post(`/api/admin/leads/${id}/restore`).set(O)).status).toBe(200);
    expect((await sales.get('/api/admin/leads')).body.total).toBe(1);
  });
  it('requires the allowed Origin for changes (CSRF)', async () => {
    const { sales } = await world();
    expect((await sales.post('/api/admin/leads').send(newLead)).status).toBe(403);
  });
});

describe('conversion to client', () => {
  it('converts once, atomically, and records history', async () => {
    const { sales, boss, db } = await world();
    const id = (await sales.post('/api/admin/leads').set(O).send({ ...newLead, company: 'Shah Traders' })).body.id;
    const r = await sales.post(`/api/admin/leads/${id}/convert`).set(O);
    expect(r.status).toBe(201);
    const client = (await sales.get(`/api/admin/clients/${r.body.clientId}`)).body.client;
    expect(client).toMatchObject({ name: 'Ravi Shah', company: 'Shah Traders', sourceLeadId: id });
    const lead = (await sales.get(`/api/admin/leads/${id}`)).body;
    expect(lead.lead.stage.key).toBe('won');
    expect(lead.lead.convertedClientId).toBe(r.body.clientId);
    expect(lead.activities[0].body).toContain('Converted to client');
    expect((await sales.post(`/api/admin/leads/${id}/convert`).set(O)).status).toBe(409);
    expect((await db.query('SELECT count(*)::int AS n FROM clients')).rows[0].n).toBe(1);
    expect((await boss.get('/api/admin/dashboard')).body.activeClients).toBe(1);
  });
  it('refuses to convert an archived lead and rolls back on failure', async () => {
    const { sales, db } = await world();
    const id = (await sales.post('/api/admin/leads').set(O).send(newLead)).body.id;
    await sales.post(`/api/admin/leads/${id}/archive`).set(O);
    expect((await sales.post(`/api/admin/leads/${id}/convert`).set(O)).status).toBe(400);
    await sales.post(`/api/admin/leads/${id}/restore`).set(O);
    await db.query(`UPDATE pipeline_stages SET key = 'closed_won' WHERE key = 'won'`); // make the final step fail inside the transaction
    await db.query(`ALTER TABLE leads ADD CONSTRAINT boom CHECK (stage_id <> 6)`);
    const r = await sales.post(`/api/admin/leads/${id}/convert`).set(O);
    expect(r.status).toBe(500);
    expect((await db.query('SELECT count(*)::int AS n FROM clients')).rows[0].n).toBe(0);
  });
});

describe('clients CRUD', () => {
  it('creates, edits, searches, adds notes, archives', async () => {
    const { sales } = await world();
    const c = await sales.post('/api/admin/clients').set(O).send({ name: 'Acme Traders', email: 'Acme@Example.com', phone: '+91 99999 11111' });
    expect(c.status).toBe(201);
    const id = c.body.id;
    expect((await sales.patch(`/api/admin/clients/${id}`).set(O).send({ status: 'inactive', notes: 'Paused' })).status).toBe(200);
    expect((await sales.patch(`/api/admin/clients/${id}`).set(O).send({ status: 'weird' })).status).toBe(400);
    expect((await sales.get('/api/admin/clients?search=acme')).body.total).toBe(1);
    expect((await sales.get('/api/admin/clients?status=active')).body.total).toBe(0);
    expect((await sales.post(`/api/admin/clients/${id}/notes`).set(O).send({ type: 'email', body: 'Sent invoice reminder' })).status).toBe(201);
    const d = (await sales.get(`/api/admin/clients/${id}`)).body;
    expect(d.client).toMatchObject({ email: 'acme@example.com', status: 'inactive' });
    expect(d.notes).toHaveLength(1);
    expect((await sales.post(`/api/admin/clients/${id}/archive`).set(O)).status).toBe(200);
    expect((await sales.get('/api/admin/clients')).body.total).toBe(0);
    expect((await sales.get('/api/admin/clients/424242')).status).toBe(404);
  });
});

describe('dashboard and export', () => {
  it('computes dashboard numbers from real records only', async () => {
    const { sales } = await world();
    const empty = (await sales.get('/api/admin/dashboard')).body;
    expect(empty).toMatchObject({ newLeads30d: 0, followUpsDue: 0, openLeads: 0, openPipelineValue: 0, winRatePercent: null, activeClients: 0 });
    const a = (await sales.post('/api/admin/leads').set(O).send(newLead)).body.id;               // due, 25,000
    await sales.post('/api/admin/leads').set(O).send({ ...newLead, name: 'Future Co', nextFollowUp: '2999-01-01', estimatedValue: 5000 });
    const w = (await sales.post('/api/admin/leads').set(O).send({ ...newLead, name: 'Won Co', estimatedValue: 100000 })).body.id;
    const l = (await sales.post('/api/admin/leads').set(O).send({ ...newLead, name: 'Lost Co' })).body.id;
    await sales.post(`/api/admin/leads/${w}/stage`).set(O).send({ stage: 'won' });
    await sales.post(`/api/admin/leads/${l}/stage`).set(O).send({ stage: 'lost' });
    const d = (await sales.get('/api/admin/dashboard')).body;
    expect(d).toMatchObject({ newLeads30d: 4, followUpsDue: 1, openLeads: 2, openPipelineValue: 30000, won: 1, lost: 1, winRatePercent: 50 });
    expect(d.followUps.map((x: any) => x.id)).toEqual([a]);
    expect(d.stages.find((s: any) => s.key === 'new_lead')).toMatchObject({ count: 2, value: 30000 });
  });
  it('exports CSV for founders, neutralises formulas, and audits the export', async () => {
    const { sales, boss } = await world();
    await sales.post('/api/admin/leads').set(O).send({ ...newLead, name: '=HYPERLINK("http://evil")', company: 'Smith, "Sons"' });
    const r = await boss.get('/api/admin/leads/export.csv');
    expect(r.headers['content-type']).toContain('text/csv');
    expect(r.text).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(r.text).toContain('"Smith, ""Sons"""');
    const logs = (await boss.get('/api/admin/audit-logs')).body.logs.map((x: any) => x.action);
    expect(logs).toContain('leads.exported');
    expect(logs).toContain('lead.created');
  });
});
