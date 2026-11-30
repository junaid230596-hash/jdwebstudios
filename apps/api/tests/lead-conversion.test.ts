import { describe, it, expect } from 'vitest';
import { ORIGIN, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN };
async function world() {
  const w = await setup();
  await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] }); await addUser(w.db, { email: 'sales@example.com', roles: ['sales'] });
  const boss = (await w.login('boss@example.com')).a; const sales = (await w.login('sales@example.com')).a;
  const lead = async (o: object = {}) => (await boss.post('/api/admin/leads').set(O).send({ name: 'Ravi Shah', email: 'ravi@shah.example', phone: '98765 43210', company: 'Shah Traders', service: 'Business website', message: 'Need a site', ...o })).body.id as number;
  const client = async (o: object) => (await boss.post('/api/admin/clients').set(O).send(o)).body.id as number;
  const count = async (t: string) => (await w.db.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n as number;
  return { ...w, boss, sales, lead, client, count };
}

describe('lead conversion: duplicate prevention', () => {
  it('stops and lists a client with the same email, phone number or company instead of creating a duplicate', async () => {
    const { boss, lead, client, count } = await world();
    const byEmail = await client({ name: 'R. Shah', email: 'RAVI@shah.example' });
    const l1 = await lead({ phone: '90000 00001' }); const r1 = await boss.post(`/api/admin/leads/${l1}/convert`).set(O).send({});
    expect(r1.status).toBe(409); expect(r1.body.reason).toBe('possible_duplicate'); expect(r1.body.duplicates.map((d: any) => d.id)).toEqual([byEmail]);
    const byPhone = await client({ name: 'Mr Shah', phone: '+91 98765-43210' });
    const l2 = await lead({ email: 'other@x.com' }); const r2 = await boss.post(`/api/admin/leads/${l2}/convert`).set(O).send({});
    expect(r2.body.duplicates.map((d: any) => d.id)).toEqual([byPhone]);
    const byCompany = await client({ name: 'Accounts', company: 'shah traders' });
    const l3 = await lead({ email: 'third@x.com', phone: '90000 00003' }); const r3 = await boss.post(`/api/admin/leads/${l3}/convert`).set(O).send({});
    expect(r3.body.duplicates.map((d: any) => d.id)).toEqual([byCompany]);
    expect(await count('clients')).toBe(3); // nothing was created by the refused attempts
  });
  it('links the lead to an existing client without creating a new one', async () => {
    const { boss, lead, client, count, db } = await world(); const existing = await client({ name: 'R. Shah', email: 'ravi@shah.example' });
    const l = await lead(); const r = await boss.post(`/api/admin/leads/${l}/convert`).set(O).send({ linkToClientId: existing });
    expect(r.status).toBe(201); expect(r.body).toMatchObject({ clientId: existing, linked: true, projectId: null }); expect(await count('clients')).toBe(1);
    const d = (await boss.get(`/api/admin/leads/${l}`)).body; expect(d.lead.convertedClientId).toBe(existing); expect(d.lead.stage.key).toBe('won'); expect(d.activities[0].body).toContain('Linked to existing client');
    expect((await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'lead.converted'`)).rows[0].n).toBe(1);
    expect((await boss.post(`/api/admin/leads/${l}/convert`).set(O).send({})).status).toBe(409); // still only once
  });
  it('creates a new client when staff confirm, and refuses an archived or unknown client to link to', async () => {
    const { boss, lead, client, count } = await world(); const existing = await client({ name: 'R. Shah', email: 'ravi@shah.example' });
    const l = await lead(); const r = await boss.post(`/api/admin/leads/${l}/convert`).set(O).send({ createNew: true });
    expect(r.status).toBe(201); expect(r.body.clientId).not.toBe(existing); expect(await count('clients')).toBe(2);
    const l2 = await lead({ email: 'z@z.com', phone: '91111 11111', company: 'Zed Co' });
    expect((await boss.post(`/api/admin/leads/${l2}/convert`).set(O).send({ linkToClientId: 99999 })).status).toBe(400);
    expect((await boss.post(`/api/admin/leads/${l2}/convert`).set(O).send({ linkToClientId: existing, createNew: true })).status).toBe(400);
    expect((await boss.post(`/api/admin/leads/${l2}/convert`).set(O).send({ surprise: 1 })).status).toBe(400);
  });
  it('still converts a lead with no look-alike client using an empty request', async () => {
    const { sales, lead, count } = await world(); const l = await lead();
    expect((await sales.post(`/api/admin/leads/${l}/convert`).set(O)).status).toBe(201); expect(await count('clients')).toBe(1);
  });
});

describe('lead conversion: optional first project', () => {
  it('creates the project for the client in the same step', async () => {
    const { boss, lead, db } = await world(); const l = await lead();
    const r = await boss.post(`/api/admin/leads/${l}/convert`).set(O).send({ project: { name: 'Shah Traders website', description: 'From the won lead' } });
    expect(r.status).toBe(201); expect(r.body.projectId).toBeTruthy();
    const pr = (await db.query('SELECT client_id, name, status FROM projects WHERE id = $1', [r.body.projectId])).rows[0];
    expect({ ...pr, client_id: Number(pr.client_id) }).toEqual({ client_id: r.body.clientId, name: 'Shah Traders website', status: 'planning' });
    expect((await boss.get(`/api/admin/leads/${l}`)).body.activities[0].body).toContain(`project #${r.body.projectId}`);
  });
  it('needs project permission, rejects a bad name, and creates nothing if the project fails', async () => {
    const { sales, boss, lead, count, db } = await world();
    await db.query(`DELETE FROM role_permissions WHERE role_id = (SELECT id FROM roles WHERE key = 'sales') AND permission_id = (SELECT id FROM permissions WHERE key = 'projects.write')`);
    const l = await lead(); expect((await sales.post(`/api/admin/leads/${l}/convert`).set(O).send({ project: { name: 'A website' } })).status).toBe(403);
    expect((await boss.post(`/api/admin/leads/${l}/convert`).set(O).send({ project: { name: 'x' } })).status).toBe(400);
    expect(await count('clients')).toBe(0);
    await db.query(`ALTER TABLE projects ADD CONSTRAINT boom CHECK (name <> 'Explode')`);
    expect((await boss.post(`/api/admin/leads/${l}/convert`).set(O).send({ project: { name: 'Explode' } })).status).toBe(500);
    expect(await count('clients')).toBe(0); expect((await boss.get(`/api/admin/leads/${l}`)).body.lead.convertedClientId).toBeNull(); // rolled back
  });
});
