import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN };
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

async function world(opts: { integrationLimit?: number } = {}) {
  const w = await setup(100, opts.integrationLimit ?? 1000);
  const ids: Record<string, string> = {};
  for (const [e, role] of [['boss', 'founder'], ['sales', 'sales'], ['fin', 'finance'], ['mgr', 'department_manager'], ['proj', 'project_member']] as const)
    ids[e] = await addUser(w.db, { email: `${e}@example.com`, roles: [role] });
  const as = async (e: string) => (await w.login(`${e}@example.com`)).a;
  const [boss, sales, fin, mgr, proj] = [await as('boss'), await as('sales'), await as('fin'), await as('mgr'), await as('proj')];
  const clientId = (await boss.post('/api/admin/clients').set(O).send({ name: 'Acme Traders' })).body.id as number;
  const webId = (await w.db.query(`SELECT id FROM divisions WHERE key = 'web'`)).rows[0].id as number;
  const aiId = (await w.db.query(`SELECT id FROM divisions WHERE key = 'ai'`)).rows[0].id as number;
  return { ...w, ids, boss, sales, fin, mgr, proj, clientId, webId, aiId };
}

describe('departments: access and management', () => {
  it('blocks anonymous callers', async () => {
    const { app } = await world();
    for (const p of ['/departments', '/department-options', '/departments/1', '/recurring', '/products', '/products/1', '/reports/departments'])
      expect((await request(app).get(`/api/admin${p}`)).status, p).toBe(401);
  });
  it('seeds the three planned departments and lets any staff pick from them', async () => {
    const { sales } = await world();
    expect((await sales.get('/api/admin/department-options')).body.departments.map((d: any) => d.name)).toEqual(expect.arrayContaining(['AI and Automation', 'Digital Marketing', 'Web Development', 'Executive Office']));
  });
  it('lets only managers create, edit and staff departments', async () => {
    const { boss, sales, mgr, ids, db } = await world();
    expect((await sales.post('/api/admin/departments').set(O).send({ name: 'Research Lab' })).status).toBe(403);
    expect((await mgr.post('/api/admin/departments').set(O).send({ name: 'Research Lab' })).status).toBe(403);
    const c = await boss.post('/api/admin/departments').set(O).send({ name: 'Research Lab', description: 'Software R&D' });
    expect(c.status).toBe(201);
    expect((await boss.post('/api/admin/departments').set(O).send({ name: 'research lab' })).status).toBe(409);
    expect((await boss.patch(`/api/admin/departments/${c.body.id}`).set(O).send({ description: 'Updated' })).status).toBe(200);
    await db.query(`UPDATE users SET is_active = false WHERE id = $1`, [ids.proj]);
    expect((await boss.put(`/api/admin/departments/${c.body.id}/members`).set(O).send({ userIds: [ids.proj] })).status).toBe(400); // inactive user
    expect((await boss.put(`/api/admin/departments/${c.body.id}/members`).set(O).send({ userIds: ['11111111-1111-1111-1111-111111111111'] })).status).toBe(400);
    expect((await boss.put(`/api/admin/departments/${c.body.id}/members`).set(O).send({ userIds: [ids.mgr, ids.sales, ids.mgr] })).status).toBe(200);
    expect((await boss.get(`/api/admin/departments/${c.body.id}`)).body.members).toHaveLength(2);
    expect((await boss.get('/api/admin/audit-logs')).body.logs.map((l: any) => l.action)).toEqual(expect.arrayContaining(['department.created', 'department.members_set']));
  });
  it('shows each person only their own departments, and hides others (same answer as "missing")', async () => {
    const { boss, mgr, sales, ids, webId, aiId } = await world();
    await boss.put(`/api/admin/departments/${webId}/members`).set(O).send({ userIds: [ids.mgr] });
    expect((await mgr.get('/api/admin/departments')).body.departments.map((d: any) => d.name)).toEqual(['Web Development']);
    expect((await boss.get('/api/admin/departments')).body.departments).toHaveLength(24);
    expect((await sales.get('/api/admin/departments')).body.departments).toHaveLength(0);
    expect((await mgr.get(`/api/admin/departments/${webId}`)).status).toBe(200);
    expect((await mgr.get(`/api/admin/departments/${aiId}`)).status).toBe(404);   // not a member
    expect((await mgr.get('/api/admin/departments/9999')).status).toBe(404);       // does not exist: same answer
    expect((await sales.get(`/api/admin/departments/${webId}`)).status).toBe(404);
  });
  it('deactivated departments cannot be used on new records', async () => {
    const { boss, sales, fin, clientId, aiId } = await world();
    expect((await boss.patch(`/api/admin/departments/${aiId}`).set(O).send({ isActive: false })).status).toBe(200);
    expect((await sales.post('/api/admin/leads').set(O).send({ name: 'Ravi Shah', phone: '9876543210', service: 'Other', divisionId: aiId })).status).toBe(400);
    expect((await boss.post('/api/admin/projects').set(O).send({ clientId, name: 'AI bot', divisionId: aiId })).status).toBe(400);
    expect((await fin.post('/api/admin/expenses').set(O).send({ category: 'software', amount: '10', expenseDate: today(), divisionId: aiId })).status).toBe(400);
    expect((await fin.post('/api/admin/invoices').set(O).send({ clientId, divisionId: aiId, items: [{ description: 'x', quantity: 1, unitPrice: '5' }] })).status).toBe(400);
    expect((await sales.get('/api/admin/department-options')).body.departments.map((d: any) => d.name)).not.toContain('AI and Automation');
  });
});

describe('department data, money and reports', () => {
  it('attributes revenue, costs and recurring income to the right department', async () => {
    const { boss, fin, mgr, ids, clientId, webId, aiId } = await world();
    await boss.put(`/api/admin/departments/${webId}/members`).set(O).send({ userIds: [ids.mgr, ids.fin] });
    const pid = (await boss.post('/api/admin/projects').set(O).send({ clientId, name: 'Shop site', divisionId: webId })).body.id;
    expect((await boss.get(`/api/admin/projects/${pid}`)).body.project.divisionName).toBe('Web Development');
    const lead = await boss.post('/api/admin/leads').set(O).send({ name: 'Ravi Shah', phone: '9876543210', service: 'Other', divisionId: webId });
    expect((await boss.get(`/api/admin/leads/${lead.body.id}`)).body.lead.divisionId).toBe(webId);
    // invoice inherits the project's department
    const inv = (await fin.post('/api/admin/invoices').set(O).send({ clientId, projectId: pid, items: [{ description: 'Build', quantity: 1, unitPrice: '10000' }] })).body.id;
    expect((await fin.get(`/api/admin/invoices/${inv}`)).body.invoice.divisionId).toBe(webId);
    await fin.post(`/api/admin/invoices/${inv}/issue`).set(O);
    await fin.post(`/api/admin/invoices/${inv}/payments`).set(O).send({ amount: '4000', paidOn: today(), method: 'upi' });
    const aiInv = (await fin.post('/api/admin/invoices').set(O).send({ clientId, divisionId: aiId, items: [{ description: 'Bot', quantity: 1, unitPrice: '3000' }] })).body.id;
    await fin.post(`/api/admin/invoices/${aiInv}/issue`).set(O);
    const noDept = (await fin.post('/api/admin/invoices').set(O).send({ clientId, items: [{ description: 'Misc', quantity: 1, unitPrice: '500' }] })).body.id;
    await fin.post(`/api/admin/invoices/${noDept}/issue`).set(O);
    await fin.post('/api/admin/expenses').set(O).send({ category: 'hosting', amount: '1500', expenseDate: today(), divisionId: webId });
    await fin.post('/api/admin/expenses').set(O).send({ category: 'software', amount: '200', expenseDate: today() });
    expect((await fin.post('/api/admin/recurring').set(O).send({ clientId, divisionId: webId, name: 'Care plan', amount: '1000', interval: 'monthly', startDate: today() })).status).toBe(201);
    expect((await fin.post('/api/admin/recurring').set(O).send({ clientId, divisionId: webId, name: 'Hosting yearly', amount: '6000', interval: 'yearly', startDate: today() })).status).toBe(201);
    const paused = (await fin.post('/api/admin/recurring').set(O).send({ clientId, divisionId: aiId, name: 'Bot care', amount: '999', interval: 'monthly', startDate: today(), status: 'paused' })).body.id;
    expect(paused).toBeTruthy();

    const rep = (await boss.get(`/api/admin/reports/departments?from=${today()}&to=${today()}`)).body;
    const by = (n: string) => rep.departments.find((d: any) => d.name === n);
    expect(by('Web Development')).toMatchObject({ invoiced: 10000, collected: 4000, expensesRecorded: 1500, profitEstimate: 2500, contractedMonthlyRecurring: 1500 });
    expect(by('AI and Automation')).toMatchObject({ invoiced: 3000, collected: 0, contractedMonthlyRecurring: 0 });   // paused service excluded
    expect(by('Not assigned to a department')).toMatchObject({ invoiced: 500, expensesRecorded: 200 });
    expect((await mgr.get('/api/admin/reports/departments')).status).toBe(403);   // no finance access

    const fd = (await fin.get(`/api/admin/departments/${webId}?from=${today()}&to=${today()}`)).body;   // finance + member
    expect(fd.money).toMatchObject({ invoiced: 10000, collected: 4000, expensesRecorded: 1500, contractedMonthlyRecurring: 1500 });
    expect(fd.projects).toBeUndefined();   // finance role cannot read projects, so none are shown
    const md = (await mgr.get(`/api/admin/departments/${webId}`)).body;   // department manager: work records, no money
    expect(md.money).toBeUndefined();
    expect(md.projects.map((p: any) => p.name)).toEqual(['Shop site']);
    expect(md.leads).toMatchObject({ open: 1, total: 1 });
    const recur = (await fin.get('/api/admin/recurring')).body;
    expect(recur.contractedMonthly).toBe(1500.0 + 0); // 1000 + 6000/12 = 1500 (AI paused excluded)
    const finance = (await boss.get(`/api/admin/reports/finance?from=${today()}&to=${today()}`)).body;
    expect(finance.recurring).toMatchObject({ contractedMonthly: 1500, activeServices: 2 });
  });
  it('validates and protects recurring services', async () => {
    const { fin, sales, clientId } = await world();
    const post = (b: object) => fin.post('/api/admin/recurring').set(O).send({ clientId, name: 'Care plan', amount: '1000', interval: 'monthly', startDate: today(), ...b });
    expect((await post({ amount: '0' })).status).toBe(400);
    expect((await post({ interval: 'weekly' })).status).toBe(400);
    expect((await post({ endDate: '2000-01-01' })).status).toBe(400);
    expect((await post({ clientId: 9999 })).status).toBe(400);
    const id = (await post({})).body.id;
    expect((await fin.patch(`/api/admin/recurring/${id}`).set(O).send({ status: 'ended' })).status).toBe(200);
    expect((await fin.get('/api/admin/recurring')).body.contractedMonthly).toBe(0);
    expect((await sales.get('/api/admin/recurring')).status).toBe(403);
    expect((await sales.post('/api/admin/recurring').set(O).send({ clientId, name: 'X plan', amount: '5', interval: 'monthly', startDate: today() })).status).toBe(403);
  });
});

describe('products and the public directory', () => {
  it('starts with Blinxot as in development and unlisted', async () => {
    const { boss, app } = await world();
    const list = (await boss.get('/api/admin/products')).body.products;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Blinxot', status: 'in_development', isPublic: false, websiteUrl: null });
    expect((await request(app).get('/api/public/products')).body.products).toEqual([]);   // nothing public until you choose
  });
  it('is founder-only to manage', async () => {
    const { sales, mgr, fin, proj } = await world();
    for (const a of [sales, mgr, fin, proj]) { expect((await a.get('/api/admin/products')).status).toBe(403); expect((await a.post('/api/admin/products').set(O).send({ name: 'Zed', brand: 'Zed' })).status).toBe(403); }
  });
  it('validates product input and only allows secure links', async () => {
    const { boss, webId } = await world();
    const post = (b: object) => boss.post('/api/admin/products').set(O).send({ name: 'Taskly', brand: 'Taskly', ...b });
    expect((await post({ websiteUrl: 'http://taskly.example' })).status).toBe(400);
    expect((await post({ websiteUrl: 'javascript:alert(1)' })).status).toBe(400);
    expect((await post({ appUrl: 'not a url' })).status).toBe(400);
    expect((await post({ status: 'shipped' })).status).toBe(400);
    expect((await post({ divisionId: 9999 })).status).toBe(400);
    expect((await post({ websiteUrl: 'https://taskly.example', divisionId: webId, releaseVersion: '0.1.0' })).status).toBe(201);
    expect((await post({})).status).toBe(409);   // same name
  });
  it('publishes only chosen products and only safe fields', async () => {
    const { boss, app } = await world();
    const id = (await boss.post('/api/admin/products').set(O).send({ name: 'Taskly', brand: 'Taskly', description: 'Task tool', status: 'beta', websiteUrl: 'https://taskly.example', internalNotes: 'SECRET plan', isPublic: true })).body.id;
    const pub = (await request(app).get('/api/public/products')).body.products;
    expect(pub).toHaveLength(1);
    expect(pub[0]).toMatchObject({ name: 'Taskly', status: 'beta', websiteUrl: 'https://taskly.example' });
    expect(JSON.stringify(pub)).not.toContain('SECRET');
    expect(Object.keys(pub[0])).not.toContain('internalNotes');
    await boss.patch(`/api/admin/products/${id}`).set(O).send({ status: 'retired' });
    expect((await request(app).get('/api/public/products')).body.products).toEqual([]);
  });
});

describe('restricted product reporting', () => {
  const metrics = (app: any, key: string, body: object) => request(app).post('/api/integrations/metrics').set('Authorization', `Bearer ${key}`).send(body);
  async function withKey() {
    const w = await world(); const pid = (await w.db.query(`SELECT id FROM products WHERE slug = 'blinxot'`)).rows[0].id as number;
    const k = await w.boss.post(`/api/admin/products/${pid}/integration-key`).set(O);
    return { ...w, pid, key: k.body.key as string, keyRes: k };
  }
  it('shows the key once, stores only a hash, and never returns it again', async () => {
    const { boss, pid, key, keyRes, db } = await withKey();
    expect(keyRes.status).toBe(201); expect(keyRes.headers['cache-control']).toBe('no-store'); expect(key).toMatch(/^jdw_[0-9a-f]{10}_/);
    const d = (await boss.get(`/api/admin/products/${pid}`)).body;
    expect(d.integration.keyPrefix).toBe(key.split('_')[1]);
    expect(JSON.stringify(d)).not.toContain(key);
    expect(JSON.stringify((await db.query('SELECT * FROM product_integrations')).rows)).not.toContain(key.split('_')[2]);
  });
  it('accepts aggregate numbers with a valid key and merges updates for a day', async () => {
    const { app, boss, pid, key } = await withKey();
    expect((await metrics(app, key, { totalAccounts: 12, activeAccounts: 9 })).status).toBe(200);
    expect((await metrics(app, key, { paidAccounts: 4, monthlyRecurringRevenue: 3996 })).status).toBe(200);
    const m = (await boss.get(`/api/admin/products/${pid}`)).body;
    expect(m.metrics[0]).toMatchObject({ date: today(), totalAccounts: 12, activeAccounts: 9, paidAccounts: 4, monthlyRecurringRevenue: 3996 });
    expect(m.metricsNote).toMatch(/not verified/i);
    expect(m.integration.lastUsedAt).toBeTruthy();
  });
  it('rejects missing, wrong, malformed, and revoked keys', async () => {
    const { app, boss, pid, key } = await withKey();
    expect((await request(app).post('/api/integrations/metrics').send({ totalAccounts: 1 })).status).toBe(401);
    expect((await metrics(app, 'jdw_0000000000_' + 'x'.repeat(40), { totalAccounts: 1 })).status).toBe(401);
    expect((await metrics(app, key.slice(0, -3) + 'abc', { totalAccounts: 1 })).status).toBe(401);
    expect((await metrics(app, 'not-a-key', { totalAccounts: 1 })).status).toBe(401);
    const rotated = (await boss.post(`/api/admin/products/${pid}/integration-key`).set(O)).body.key;
    expect((await metrics(app, key, { totalAccounts: 1 })).status).toBe(401);          // old key revoked by rotation
    expect((await metrics(app, rotated, { totalAccounts: 1 })).status).toBe(200);
    expect((await boss.delete(`/api/admin/products/${pid}/integration-key`).set(O)).status).toBe(200);
    expect((await metrics(app, rotated, { totalAccounts: 1 })).status).toBe(401);
  });
  it('accepts only the allowed aggregate fields (no customer data) and sane numbers', async () => {
    const { app, key } = await withKey();
    expect((await metrics(app, key, { totalAccounts: 5, customerEmails: ['a@b.com'] })).status).toBe(400);
    expect((await metrics(app, key, { email: 'a@b.com', totalAccounts: 5 })).status).toBe(400);
    expect((await metrics(app, key, {})).status).toBe(400);
    expect((await metrics(app, key, { totalAccounts: -1 })).status).toBe(400);
    expect((await metrics(app, key, { totalAccounts: 1.5 })).status).toBe(400);
    expect((await metrics(app, key, { monthlyRecurringRevenue: '5' })).status).toBe(400);
    expect((await metrics(app, key, { totalAccounts: 5, activeAccounts: 9 })).status).toBe(400);   // active cannot exceed total
    expect((await metrics(app, key, { totalAccounts: 5, paidAccounts: 6 })).status).toBe(400);
  });
  it('a key cannot reach anything else, and retiring a product stops its reports', async () => {
    const { app, boss, pid, key } = await withKey();
    expect((await request(app).get('/api/admin/products').set('Authorization', `Bearer ${key}`)).status).toBe(401);
    expect((await request(app).post('/api/admin/leads').set(O).set('Authorization', `Bearer ${key}`).send({})).status).toBe(401);
    await boss.patch(`/api/admin/products/${pid}`).set(O).send({ status: 'retired' });
    expect((await metrics(app, key, { totalAccounts: 1 })).status).toBe(401);
    expect((await boss.post(`/api/admin/products/${pid}/integration-key`).set(O)).status).toBe(409);
    const actions = (await boss.get('/api/admin/audit-logs')).body.logs.map((l: any) => l.action);
    expect(actions).toEqual(expect.arrayContaining(['product.key_created', 'product.updated']));
  });
  it('rate limits the reporting endpoint', async () => {
    const w = await world({ integrationLimit: 3 }); const pid = (await w.db.query(`SELECT id FROM products LIMIT 1`)).rows[0].id;
    const key = (await w.boss.post(`/api/admin/products/${pid}/integration-key`).set(O)).body.key;
    for (let n = 0; n < 3; n++) await metrics(w.app, key, { totalAccounts: n });
    expect((await metrics(w.app, key, { totalAccounts: 9 })).status).toBe(429);
  });
});
