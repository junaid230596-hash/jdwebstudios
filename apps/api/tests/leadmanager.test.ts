import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN };
const SITE = 'https://acme.example';

async function world(intakeLimit = 1000) {
  const w = await setup(1000, 1000, { intakeLimit, globalLimit: 100000 });
  await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] });
  await addUser(w.db, { email: 'sales@example.com', roles: ['sales'] });
  await addUser(w.db, { email: 'fin@example.com', roles: ['finance'] });
  const boss = (await w.login('boss@example.com')).a;
  const sales = (await w.login('sales@example.com')).a;
  const fin = (await w.login('fin@example.com')).a;
  const mk = async (name: string, slug: string, origins: string[] = []) => {
    const clientId = (await boss.post('/api/admin/clients').set(O).send({ name })).body.id;
    const r = await boss.post('/api/admin/lm/workspaces').set(O).send({ clientId, name, slug, allowedOrigins: origins });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return { clientId, id: r.body.id as number };
  };
  const key = async (wsId: number, scopes: string[] = ['leads:create'], label = 'Website') => {
    const r = await boss.post(`/api/admin/lm/workspaces/${wsId}/credentials`).set(O).send({ label, scopes });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return { id: r.body.id as number, key: r.body.key as string };
  };
  const send = (k: string, b: object, origin?: string) => {
    let q = request(w.app).post('/api/lm/intake').set('Authorization', `Bearer ${k}`);
    if (origin) q = q.set('Origin', origin);
    return q.send(b);
  };
  return { ...w, boss, sales, fin, mk, key, send };
}

describe('lead manager: staff access', () => {
  it('refuses anonymous and finance staff; sales can read but not manage', async () => {
    const { app, fin, sales, mk } = await world();
    const a = await mk('Acme', 'acme');
    expect((await request(app).get('/api/admin/lm/workspaces')).status).toBe(401);
    expect((await fin.get('/api/admin/lm/workspaces')).status).toBe(403);
    expect((await sales.get('/api/admin/lm/workspaces')).status).toBe(200);
    expect((await sales.get(`/api/admin/lm/workspaces/${a.id}/credentials`)).status).toBe(403);
    expect((await sales.post(`/api/admin/lm/workspaces/${a.id}/credentials`).set(O).send({ label: 'Nope' })).status).toBe(403);
    expect((await sales.post('/api/admin/lm/workspaces').set(O).send({ clientId: 1, name: 'No', slug: 'no' })).status).toBe(403);
  });
  it('creates one workspace per client with the default pipeline and a 409 for a second', async () => {
    const { boss, db, mk } = await world();
    const a = await mk('Acme', 'acme');
    expect((await db.query('SELECT count(*)::int AS n FROM lm_stages WHERE workspace_id = $1', [a.id])).rows[0].n).toBe(8);
    expect((await boss.post('/api/admin/lm/workspaces').set(O).send({ clientId: a.clientId, name: 'Again', slug: 'again' })).status).toBe(409);
    expect((await boss.post('/api/admin/lm/workspaces').set(O).send({ clientId: 99999, name: 'Ghost', slug: 'ghost' })).status).toBe(400);
    expect((await boss.post('/api/admin/lm/workspaces').set(O).send({ clientId: a.clientId, name: 'Bad', slug: 'x', allowedOrigins: ['http://insecure.example'] })).status).toBe(400);
  });
});

describe('lead manager: credentials', () => {
  it('shows the key once, stores only a hash, and regenerating kills the old key', async () => {
    const { boss, db, mk, key, send } = await world();
    const a = await mk('Acme', 'acme');
    const k = await key(a.id);
    expect(k.key).toMatch(/^jdlm_[0-9a-f]{10}_/);
    const stored = (await db.query('SELECT secret_hash FROM lm_api_credentials WHERE id = $1', [k.id])).rows[0].secret_hash;
    expect(stored).not.toContain(k.key.split('_')[2]);
    const list = JSON.stringify((await boss.get(`/api/admin/lm/workspaces/${a.id}/credentials`)).body);
    expect(list).not.toContain(k.key); expect(list).not.toContain('secret_hash');
    expect((await send(k.key, { name: 'A', email: 'a@x.com' })).status).toBe(201);
    const re = await boss.post(`/api/admin/lm/workspaces/${a.id}/credentials/${k.id}/regenerate`).set(O).send({});
    expect(re.status).toBe(201);
    expect((await send(k.key, { name: 'B', email: 'b@x.com' })).status).toBe(401);
    expect((await send(re.body.key, { name: 'B', email: 'b@x.com' })).status).toBe(201);
    expect((await boss.post(`/api/admin/lm/workspaces/${a.id}/credentials/${re.body.id}/revoke`).set(O).send({})).status).toBe(200);
    expect((await send(re.body.key, { name: 'C', email: 'c@x.com' })).status).toBe(401);
  });
  it('will not create a browser key without an allowed website, and gives instructions without a real key', async () => {
    const { boss, mk } = await world();
    const a = await mk('Acme', 'acme');
    expect((await boss.post(`/api/admin/lm/workspaces/${a.id}/credentials`).set(O).send({ label: 'Browser', scopes: ['leads:embed'] })).status).toBe(400);
    const s = await boss.get(`/api/admin/lm/workspaces/${a.id}/snippet`);
    expect(s.status).toBe(200); expect(s.body.curl).toContain('YOUR_API_KEY'); expect(JSON.stringify(s.body)).not.toMatch(/jdlm_[0-9a-f]{10}/);
  });
});

describe('lead manager: intake', () => {
  it('rejects missing, malformed and unknown keys', async () => {
    const { app, send } = await world();
    expect((await request(app).post('/api/lm/intake').send({ name: 'A', email: 'a@x.com' })).status).toBe(401);
    expect((await send('jdlm_0000000000_' + 'a'.repeat(30), { name: 'A', email: 'a@x.com' })).status).toBe(401);
    expect((await send('garbage', { name: 'A', email: 'a@x.com' })).status).toBe(401);
  });
  it('creates a lead from a server (API) key in the first pipeline stage and logs it', async () => {
    const { db, boss, mk, key, send } = await world();
    const a = await mk('Acme', 'acme'); const k = await key(a.id);
    const r = await send(k.key, { name: 'Asha Rao', email: 'ASHA@Example.com', phone: '+91 98765 43210', message: 'Need a quote', externalId: 'o-1', consent: true });
    expect(r.status).toBe(201);
    const l = (await db.query(`SELECT l.*, s.key AS stage FROM lm_leads l JOIN lm_stages s ON s.id = l.stage_id WHERE l.id = $1`, [r.body.id])).rows[0];
    expect(Number(l.workspace_id)).toBe(a.id); expect(l.stage).toBe('new'); expect(l.email).toBe('asha@example.com'); expect(l.source).toBe('api'); expect(l.consent).toBe(true); expect(l.is_read).toBe(false);
    expect((await db.query(`SELECT channel, outcome FROM lm_integration_logs WHERE workspace_id = $1`, [a.id])).rows).toEqual([{ channel: 'api', outcome: 'accepted' }]);
    const logs = await boss.get(`/api/admin/lm/workspaces/${a.id}/integration-logs`);
    expect(logs.body.logs[0].outcome).toBe('accepted'); expect(JSON.stringify(logs.body)).not.toContain('ip_hash');
  });
  it('validates input: contact required, unknown fields refused, honeypot looks successful but stores nothing', async () => {
    const { db, mk, key, send } = await world();
    const a = await mk('Acme', 'acme'); const k = await key(a.id);
    expect((await send(k.key, { name: 'No contact' })).status).toBe(400);
    expect((await send(k.key, { name: 'X', email: 'not-an-email' })).status).toBe(400);
    expect((await send(k.key, { name: 'X', email: 'x@x.com', workspace_id: 2 })).status).toBe(400); // cannot pick a workspace
    expect((await send(k.key, { name: 'Bot', email: 'bot@x.com', _hp: 'http://spam' })).status).toBe(201);
    expect((await db.query(`SELECT count(*)::int AS n FROM lm_leads`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT outcome FROM lm_integration_logs WHERE reason = 'honeypot'`)).rows[0].outcome).toBe('spam');
  });
  it('isolates workspaces: a key writes only to its own workspace and staff lists are per workspace', async () => {
    const { boss, mk, key, send } = await world();
    const a = await mk('Acme', 'acme'); const b = await mk('Globex', 'globex');
    const ka = await key(a.id); const kb = await key(b.id);
    await send(ka.key, { name: 'For Acme', email: 'one@x.com' }); await send(kb.key, { name: 'For Globex', email: 'two@x.com' });
    const la = (await boss.get(`/api/admin/lm/workspaces/${a.id}/leads`)).body; const lb = (await boss.get(`/api/admin/lm/workspaces/${b.id}/leads`)).body;
    expect(la.leads.map((l: any) => l.name)).toEqual(['For Acme']); expect(lb.leads.map((l: any) => l.name)).toEqual(['For Globex']);
    const lead = la.leads[0];
    expect((await boss.patch(`/api/admin/lm/workspaces/${b.id}/leads/${lead.id}`).set(O).send({ priority: 'high' })).status).toBe(404); // A's lead through B's door
    const stageOfB = (await boss.get(`/api/admin/lm/workspaces/${b.id}/leads`)).body.leads[0].stage_key; expect(stageOfB).toBe('new');
  });
  it('flags duplicates instead of creating them: same email, and repeated external id', async () => {
    const { db, mk, key, send } = await world();
    const a = await mk('Acme', 'acme'); const k = await key(a.id);
    const first = await send(k.key, { name: 'Asha', email: 'asha@x.com', externalId: 'e-1' });
    const again = await send(k.key, { name: 'Asha R', email: 'asha@x.com', message: 'Second message' });
    const retry = await send(k.key, { name: 'Asha', email: 'other@x.com', externalId: 'e-1' });
    expect(first.status).toBe(201); expect(again.status).toBe(200); expect(again.body).toMatchObject({ duplicate: true, id: first.body.id }); expect(retry.body).toMatchObject({ duplicate: true, id: first.body.id });
    expect((await db.query('SELECT count(*)::int AS n FROM lm_leads')).rows[0].n).toBe(1);
    expect((await db.query(`SELECT body FROM lm_lead_activities WHERE lead_id = $1`, [first.body.id])).rows[0].body).toContain('Second message');
  });
  it('treats the same email in two workspaces as two separate leads', async () => {
    const { db, mk, key, send } = await world();
    const a = await mk('Acme', 'acme'); const b = await mk('Globex', 'globex');
    expect((await send((await key(a.id)).key, { name: 'Same', email: 'same@x.com' })).status).toBe(201);
    expect((await send((await key(b.id)).key, { name: 'Same', email: 'same@x.com' })).status).toBe(201);
    expect((await db.query('SELECT count(*)::int AS n FROM lm_leads')).rows[0].n).toBe(2);
  });
  it('browser (embed) keys work only from an allowed website; server keys never from a browser', async () => {
    const { mk, key, send, app } = await world();
    const a = await mk('Acme', 'acme', [SITE]);
    const emb = await key(a.id, ['leads:embed'], 'Form'); const srv = await key(a.id, ['leads:create'], 'Server');
    const ok = await send(emb.key, { name: 'Visitor', email: 'v@x.com' }, SITE);
    expect(ok.status).toBe(201);
    expect((await send(emb.key, { name: 'Evil', email: 'e@x.com' }, 'https://evil.example')).status).toBe(403);
    expect((await send(emb.key, { name: 'Server', email: 's@x.com' })).status).toBe(403); // embed key has no server scope
    expect((await send(srv.key, { name: 'Browser', email: 'b@x.com' }, SITE)).status).toBe(403); // server key refused in a browser
    const pre = await request(app).options('/api/lm/intake').set('Origin', SITE).set('Access-Control-Request-Method', 'POST').set('Access-Control-Request-Headers', 'authorization,content-type');
    expect(pre.status).toBe(204); expect(pre.headers['access-control-allow-origin']).toBe(SITE); expect(pre.headers['access-control-allow-credentials']).toBeUndefined();
  });
  it('enforces suspended workspaces, monthly limits, required consent and custom fields', async () => {
    const { boss, db, mk, key, send } = await world();
    const a = await mk('Acme', 'acme'); const k = await key(a.id);
    await db.query(`INSERT INTO lm_custom_fields (workspace_id, key, label, field_type, is_required) VALUES ($1,'budget','Budget','number',true)`, [a.id]);
    expect((await send(k.key, { name: 'X', email: 'x@x.com' })).status).toBe(400); // required custom field missing
    expect((await send(k.key, { name: 'X', email: 'x@x.com', custom: { budget: 'lots' } })).status).toBe(400); // wrong type
    expect((await send(k.key, { name: 'X', email: 'x@x.com', custom: { secret: 1, budget: 5 } })).status).toBe(400); // undefined field
    expect((await send(k.key, { name: 'X', email: 'x@x.com', custom: { budget: 5000 } })).status).toBe(201);
    await boss.patch(`/api/admin/lm/workspaces/${a.id}`).set(O).send({ requireConsent: true, monthlyLeadLimit: 1 });
    expect((await send(k.key, { name: 'Y', email: 'y@x.com', custom: { budget: 1 } })).status).toBe(400); // consent
    expect((await send(k.key, { name: 'Y', email: 'y@x.com', custom: { budget: 1 }, consent: true })).status).toBe(429); // limit reached
    await boss.patch(`/api/admin/lm/workspaces/${a.id}`).set(O).send({ status: 'suspended' });
    expect((await send(k.key, { name: 'Z', email: 'z@x.com', custom: { budget: 1 }, consent: true })).status).toBe(403);
  });
  it('rate limits a key', async () => {
    const { mk, key, send } = await world(3);
    const a = await mk('Acme', 'acme'); const k = await key(a.id);
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await send(k.key, { name: 'N', email: `n${i}@x.com` })).status);
    expect(codes.slice(0, 3)).toEqual([201, 201, 201]); expect(codes.slice(3)).toEqual([429, 429]);
  });
});

describe('lead manager: working a lead', () => {
  it('moves stages inside the workspace only, assigns staff, and records activity', async () => {
    const { boss, db, mk, key, send } = await world();
    const a = await mk('Acme', 'acme'); const b = await mk('Globex', 'globex');
    const lead = (await send((await key(a.id)).key, { name: 'Asha', email: 'a@x.com' })).body.id;
    const stage = async (ws: number, k: string) => Number((await db.query('SELECT id FROM lm_stages WHERE workspace_id = $1 AND key = $2', [ws, k])).rows[0].id);
    expect((await boss.patch(`/api/admin/lm/workspaces/${a.id}/leads/${lead}`).set(O).send({ stageId: await stage(b.id, 'won') })).status).toBe(400); // other workspace's stage
    const me = (await db.query(`SELECT id FROM users WHERE email = 'sales@example.com'`)).rows[0].id;
    const ok = await boss.patch(`/api/admin/lm/workspaces/${a.id}/leads/${lead}`).set(O).send({ stageId: await stage(a.id, 'contacted'), assignedTo: me, priority: 'high', isRead: true, nextFollowUp: '2026-12-01T10:00:00+05:30' });
    expect(ok.status).toBe(200);
    expect((await boss.post(`/api/admin/lm/workspaces/${a.id}/leads/${lead}/notes`).set(O).send({ body: 'Called, wants a quote', type: 'call' })).status).toBe(201);
    const types = (await db.query('SELECT type FROM lm_lead_activities WHERE lead_id = $1 ORDER BY id', [lead])).rows.map((r: any) => r.type);
    expect(types).toEqual(['stage_change', 'assignment', 'call']);
    expect((await boss.patch(`/api/admin/lm/workspaces/${a.id}/leads/${lead}`).set(O).send({ assignedTo: '00000000-0000-4000-8000-000000000009' })).status).toBe(400);
  });
});

describe('group approvals: founder authority', () => {
  it('stops a non-founder from approving, including their own request', async () => {
    const w = await world();
    await w.db.query(`INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.key = 'sales' AND p.key = 'approvals.manage' ON CONFLICT DO NOTHING`);
    const req = await w.sales.post('/api/admin/group/approvals').set(O).send({ requestType: 'spend', title: 'Buy tool', details: 'Annual plan' });
    expect(req.status).toBe(201);
    expect((await w.sales.patch(`/api/admin/group/approvals/${req.body.id}/decision`).set(O).send({ decision: 'approved' })).status).toBe(403);
    expect((await w.boss.patch(`/api/admin/group/approvals/${req.body.id}/decision`).set(O).send({ decision: 'approved' })).status).toBe(200);
  });
});
