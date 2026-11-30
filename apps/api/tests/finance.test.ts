import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN };
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

async function world() {
  const w = await setup();
  for (const [e, role] of [['boss', 'founder'], ['sales', 'sales'], ['fin', 'finance'], ['mgr', 'department_manager'], ['proj', 'project_member']] as const)
    await addUser(w.db, { email: `${e}@example.com`, roles: [role] });
  const as = async (e: string) => (await w.login(`${e}@example.com`)).a;
  const boss = await as('boss'), sales = await as('sales'), fin = await as('fin'), mgr = await as('mgr'), proj = await as('proj');
  const clientId = (await boss.post('/api/admin/clients').set(O).send({ name: 'Acme Traders' })).body.id as number;
  return { ...w, boss, sales, fin, mgr, proj, clientId };
}
const items = [{ description: 'Website design', quantity: 1, unitPrice: '10000' }];
const invoice = (clientId: number, extra: object = {}) => ({ clientId, items, ...extra });
async function issued(fin: any, clientId: number, extra: object = {}) {
  const id = (await fin.post('/api/admin/invoices').set(O).send(invoice(clientId, extra))).body.id;
  const r = await fin.post(`/api/admin/invoices/${id}/issue`).set(O);
  return { id: id as number, number: r.body.number as string };
}

describe('access control for projects, finance and reports', () => {
  it('blocks anonymous callers', async () => {
    const { app } = await world();
    for (const p of ['/projects', '/tasks', '/invoices', '/payments', '/expenses', '/proposals', '/reports/finance', '/reports/sales', '/reports/outstanding', '/dashboard/finance'])
      expect((await request(app).get(`/api/admin${p}`)).status, p).toBe(401);
  });
  it('enforces role permissions', async () => {
    const { sales, fin, mgr, proj, clientId } = await world();
    expect((await sales.get('/api/admin/invoices')).status).toBe(403);
    expect((await sales.get('/api/admin/expenses')).status).toBe(403);
    expect((await sales.get('/api/admin/proposals')).status).toBe(200);
    expect((await sales.post('/api/admin/proposals').set(O).send({ clientId, title: 'Website proposal' })).status).toBe(201);
    expect((await sales.get('/api/admin/projects')).status).toBe(403);
    expect((await proj.get('/api/admin/projects')).status).toBe(200);
    expect((await proj.get('/api/admin/invoices')).status).toBe(403);
    expect((await proj.post('/api/admin/invoices').set(O).send(invoice(clientId))).status).toBe(403);
    expect((await fin.get('/api/admin/invoices')).status).toBe(200);
    expect((await fin.post('/api/admin/projects').set(O).send({ clientId, name: 'X project' })).status).toBe(403);
    expect((await mgr.get('/api/admin/reports/sales')).status).toBe(200);
    expect((await mgr.get('/api/admin/reports/finance')).status).toBe(403);   // managers see no revenue figures
    expect((await mgr.get('/api/admin/dashboard/finance')).status).toBe(403);
    expect((await sales.get('/api/admin/reports/sales')).status).toBe(403);
  });
});

describe('projects, milestones and tasks', () => {
  it('runs a project lifecycle', async () => {
    const { proj, boss, db, clientId } = await world();
    const bad = await proj.post('/api/admin/projects').set(O).send({ clientId, name: 'Shop site', startDate: '2026-05-10', dueDate: '2026-05-01' });
    expect(bad.status).toBe(400);
    expect((await proj.post('/api/admin/projects').set(O).send({ clientId: 99999, name: 'Shop site' })).status).toBe(400);
    const owner = (await db.query(`SELECT id FROM users WHERE email = 'proj@example.com'`)).rows[0].id;
    const id = (await proj.post('/api/admin/projects').set(O).send({ clientId, name: 'Shop site', status: 'active', priority: 'high', dueDate: '2020-01-01', ownerId: owner })).body.id;
    const m = await proj.post(`/api/admin/projects/${id}/milestones`).set(O).send({ title: 'Design approved', dueDate: '2026-12-01' });
    expect(m.status).toBe(201);
    const t = await proj.post(`/api/admin/projects/${id}/tasks`).set(O).send({ title: 'Build home page', assigneeId: owner, milestoneId: m.body.id, dueDate: '2020-01-02' });
    expect(t.status).toBe(201);
    const other = (await proj.post('/api/admin/projects').set(O).send({ clientId, name: 'Other project' })).body.id;
    expect((await proj.post(`/api/admin/projects/${other}/tasks`).set(O).send({ title: 'Wrong milestone', milestoneId: m.body.id })).status).toBe(400);
    let d = (await proj.get(`/api/admin/projects/${id}`)).body;
    expect(d.project).toMatchObject({ clientName: 'Acme Traders', taskTotal: 1, taskDone: 0, overdue: true, priority: 'high' });
    expect((await proj.get('/api/admin/tasks?assignee=me&open=1')).body.tasks).toHaveLength(1);
    expect((await proj.patch(`/api/admin/tasks/${t.body.id}`).set(O).send({ status: 'done' })).status).toBe(200);
    expect((await proj.patch(`/api/admin/milestones/${m.body.id}`).set(O).send({ status: 'done' })).status).toBe(200);
    expect((await proj.patch(`/api/admin/projects/${id}`).set(O).send({ status: 'completed' })).status).toBe(200);
    d = (await proj.get(`/api/admin/projects/${id}`)).body;
    expect(d.project.taskDone).toBe(1); expect(d.project.completedAt).toBeTruthy(); expect(d.project.overdue).toBe(false);
    expect((await proj.patch(`/api/admin/projects/${id}`).set(O).send({ status: 'active' })).status).toBe(200);
    expect((await proj.get(`/api/admin/projects/${id}`)).body.project.completedAt).toBeNull();
    expect((await proj.patch(`/api/admin/projects/${id}`).set(O).send({ clientId: 5 })).status).toBe(400);
    expect((await proj.get('/api/admin/projects?status=active')).body.total).toBe(1);
    expect((await proj.post(`/api/admin/projects/${id}/archive`).set(O)).status).toBe(200);
    expect((await proj.get('/api/admin/projects')).body.total).toBe(1);
    expect((await boss.get('/api/admin/projects?archived=1')).body.total).toBe(1);
    expect((await proj.delete(`/api/admin/tasks/${t.body.id}`).set(O)).status).toBe(200);
    expect((await proj.get('/api/admin/projects/777')).status).toBe(404);
  });
});

describe('invoices', () => {
  it('computes totals on the server, ignoring any client-sent totals', async () => {
    const { fin, clientId } = await world();
    const r = await fin.post('/api/admin/invoices').set(O).send({ clientId, items: [{ description: 'Design', quantity: '2.5', unitPrice: '199.99' }], discount: '10', taxLabel: 'GST', taxRatePercent: 18, total: 1, subtotal: 1 });
    expect(r.status).toBe(201);
    const d = (await fin.get(`/api/admin/invoices/${r.body.id}`)).body;
    expect(d.invoice).toMatchObject({ status: 'draft', number: null, subtotal: 499.98, discount: 10, tax: 88.2, total: 578.18, taxLabel: 'GST', taxRatePercent: 18 });
    expect(d.items[0]).toMatchObject({ quantity: 2.5, unitPrice: 199.99, lineTotal: 499.98 });
  });
  it('applies no tax unless one is configured', async () => {
    const { fin, clientId } = await world();
    const id = (await fin.post('/api/admin/invoices').set(O).send(invoice(clientId))).body.id;
    expect((await fin.get(`/api/admin/invoices/${id}`)).body.invoice).toMatchObject({ tax: 0, total: 10000, taxLabel: null, taxRatePercent: null });
  });
  it('validates input', async () => {
    const { fin, clientId, db } = await world();
    const post = (b: object) => fin.post('/api/admin/invoices').set(O).send(b);
    expect((await post(invoice(clientId, { discount: '20000' }))).status).toBe(400);
    expect((await post({ clientId, items: [{ description: 'x', quantity: '0', unitPrice: '5' }] })).status).toBe(400);
    expect((await post({ clientId, items: [{ description: 'x', quantity: '1', unitPrice: '5.555' }] })).status).toBe(400);
    expect((await post({ clientId, items: [{ description: 'x', quantity: '1', unitPrice: '-5' }] })).status).toBe(400);
    expect((await post(invoice(clientId, { issueDate: '2026-05-10', dueDate: '2026-05-01' }))).status).toBe(400);
    expect((await post(invoice(99999))).status).toBe(400);
    const other = (await db.query(`INSERT INTO clients (name) VALUES ('Other Co') RETURNING id`)).rows[0].id;
    const pid = (await db.query(`INSERT INTO projects (client_id, name) VALUES ($1, 'Their project') RETURNING id`, [other])).rows[0].id;
    expect((await post(invoice(clientId, { projectId: Number(pid) }))).status).toBe(400); // project of another client
  });
  it('assigns sequential numbers only on issue, and locks issued invoices', async () => {
    const { fin, clientId } = await world();
    const draft = (await fin.post('/api/admin/invoices').set(O).send(invoice(clientId))).body.id; // never issued: must not burn a number
    const a = await issued(fin, clientId); const b = await issued(fin, clientId);
    expect([a.number, b.number]).toEqual(['INV-0001', 'INV-0002']);
    expect((await fin.put(`/api/admin/invoices/${a.id}`).set(O).send(invoice(clientId))).status).toBe(409);
    expect((await fin.delete(`/api/admin/invoices/${a.id}`).set(O)).status).toBe(409);
    expect((await fin.post(`/api/admin/invoices/${a.id}/issue`).set(O)).status).toBe(409);
    expect((await fin.put(`/api/admin/invoices/${draft}`).set(O).send(invoice(clientId, { notes: 'Edited' }))).status).toBe(200);
    expect((await fin.post(`/api/admin/invoices/${draft}/issue`).set(O)).body.number).toBe('INV-0003');
    const empty = (await fin.post('/api/admin/invoices').set(O).send({ clientId })).body.id;
    expect((await fin.post(`/api/admin/invoices/${empty}/issue`).set(O)).status).toBe(400);
    expect((await fin.delete(`/api/admin/invoices/${empty}`).set(O)).status).toBe(200);
  });
});

describe('payments', () => {
  it('handles partial payments, receipts, and outstanding balance', async () => {
    const { fin, clientId } = await world();
    const inv = await issued(fin, clientId);
    const pay = (amount: string, extra: object = {}) => fin.post(`/api/admin/invoices/${inv.id}/payments`).set(O).send({ amount, paidOn: today(), method: 'upi', ...extra });
    const p1 = await pay('4000'); expect(p1.status).toBe(201); expect(p1.body.receiptNumber).toBe('RCT-0001');
    let d = (await fin.get(`/api/admin/invoices/${inv.id}`)).body.invoice;
    expect(d).toMatchObject({ paid: 4000, outstanding: 6000, paymentState: 'partial' });
    expect((await pay('6000.01')).status).toBe(400);                      // more than outstanding
    expect((await pay('0')).status).toBe(400);
    expect((await pay('-1')).status).toBe(400);
    expect((await pay('100', { paidOn: '2999-01-01' })).status).toBe(400); // future date
    expect((await pay('100', { method: 'bitcoin' })).status).toBe(400);
    expect((await pay('6000')).body.receiptNumber).toBe('RCT-0002');
    d = (await fin.get(`/api/admin/invoices/${inv.id}`)).body.invoice;
    expect(d).toMatchObject({ outstanding: 0, paymentState: 'paid' });
    expect((await pay('1')).status).toBe(400);
  });
  it('only accepts payments on issued invoices', async () => {
    const { fin, clientId } = await world();
    const draft = (await fin.post('/api/admin/invoices').set(O).send(invoice(clientId))).body.id;
    expect((await fin.post(`/api/admin/invoices/${draft}/payments`).set(O).send({ amount: '10', paidOn: today(), method: 'cash' })).status).toBe(409);
  });
  it('never lets simultaneous payments exceed the invoice total', async () => {
    const { fin, clientId } = await world();
    const inv = await issued(fin, clientId);
    const send = () => fin.post(`/api/admin/invoices/${inv.id}/payments`).set(O).send({ amount: '6000', paidOn: today(), method: 'bank_transfer' });
    const [a, b] = await Promise.all([send(), send()]);
    expect([a.status, b.status].sort()).toEqual([201, 400]);
    expect((await fin.get(`/api/admin/invoices/${inv.id}`)).body.invoice.paid).toBe(6000);
  });
  it('voids payments and invoices safely, keeping history', async () => {
    const { fin, clientId, boss } = await world();
    const inv = await issued(fin, clientId);
    const p = await fin.post(`/api/admin/invoices/${inv.id}/payments`).set(O).send({ amount: '2500', paidOn: today(), method: 'cash' });
    expect((await fin.post(`/api/admin/invoices/${inv.id}/void`).set(O).send({ reason: 'Wrong client' })).status).toBe(409); // has a live payment
    expect((await fin.post(`/api/admin/payments/${p.body.id}/void`).set(O).send({ reason: 'x' })).status).toBe(400);          // reason too short
    expect((await fin.post(`/api/admin/payments/${p.body.id}/void`).set(O).send({ reason: 'Entered twice' })).status).toBe(200);
    expect((await fin.get(`/api/admin/invoices/${inv.id}`)).body.invoice).toMatchObject({ paid: 0, outstanding: 10000 });
    expect((await fin.post(`/api/admin/payments/${p.body.id}/void`).set(O).send({ reason: 'Entered twice' })).status).toBe(404);
    expect((await fin.post(`/api/admin/invoices/${inv.id}/void`).set(O).send({ reason: 'Wrong client' })).status).toBe(200);
    const d = (await fin.get(`/api/admin/invoices/${inv.id}`)).body;
    expect(d.invoice).toMatchObject({ status: 'void', number: inv.number, outstanding: 0 });
    expect(d.payments).toHaveLength(1);
    expect((await fin.post(`/api/admin/invoices/${inv.id}/payments`).set(O).send({ amount: '1', paidOn: today(), method: 'cash' })).status).toBe(409);
    const actions = (await boss.get('/api/admin/audit-logs')).body.logs.map((l: any) => l.action);
    expect(actions).toEqual(expect.arrayContaining(['invoice.issued', 'payment.recorded', 'payment.voided', 'invoice.voided']));
  });
  it('flags overdue invoices', async () => {
    const { fin, clientId } = await world();
    const inv = await issued(fin, clientId, { dueDate: '2020-01-01' });
    expect((await fin.get(`/api/admin/invoices/${inv.id}`)).body.invoice.overdue).toBe(true);
    expect((await fin.get('/api/admin/invoices?unpaid=1')).body.total).toBe(1);
  });
});

describe('expenses', () => {
  it('records, filters, edits and voids expenses', async () => {
    const { fin, sales } = await world();
    const post = (b: object) => fin.post('/api/admin/expenses').set(O).send(b);
    expect((await post({ category: 'hosting', amount: '0', expenseDate: today() })).status).toBe(400);
    expect((await post({ category: 'nonsense', amount: '10', expenseDate: today() })).status).toBe(400);
    expect((await post({ category: 'hosting', amount: '10', expenseDate: 'yesterday' })).status).toBe(400);
    const a = await post({ category: 'hosting', amount: '1500.50', expenseDate: today(), vendor: 'Railway' });
    await post({ category: 'software', amount: '500', expenseDate: '2020-01-15', paymentStatus: 'unpaid' });
    expect(a.status).toBe(201);
    const all = (await fin.get('/api/admin/expenses')).body; expect(all.expenses).toHaveLength(2); expect(all.totalAmount).toBe(2000.5);
    expect((await fin.get('/api/admin/expenses?category=software')).body.expenses).toHaveLength(1);
    expect((await fin.get('/api/admin/expenses?from=2020-01-01&to=2020-12-31')).body.expenses).toHaveLength(1);
    expect((await fin.patch(`/api/admin/expenses/${a.body.id}`).set(O).send({ amount: '1600' })).status).toBe(200);
    expect((await fin.post(`/api/admin/expenses/${a.body.id}/void`).set(O)).status).toBe(200);
    expect((await fin.get('/api/admin/expenses')).body.expenses).toHaveLength(1);
    expect((await sales.post('/api/admin/expenses').set(O).send({ category: 'hosting', amount: '10', expenseDate: today() })).status).toBe(403);
  });
});

describe('proposals', () => {
  it('numbers proposals and updates status', async () => {
    const { sales, clientId } = await world();
    const a = await sales.post('/api/admin/proposals').set(O).send({ clientId, title: 'Website for shop', amount: '50000', validUntil: '2026-12-31' });
    const b = await sales.post('/api/admin/proposals').set(O).send({ clientId, title: 'SEO retainer' });
    expect((await sales.get(`/api/admin/proposals/${a.body.id}`)).body.proposal).toMatchObject({ number: 'PRO-0001', amount: 50000, status: 'draft' });
    expect((await sales.get(`/api/admin/proposals/${b.body.id}`)).body.proposal.number).toBe('PRO-0002');
    expect((await sales.patch(`/api/admin/proposals/${a.body.id}`).set(O).send({ status: 'accepted' })).status).toBe(200);
    expect((await sales.patch(`/api/admin/proposals/${a.body.id}`).set(O).send({ status: 'maybe' })).status).toBe(400);
    expect((await sales.get('/api/admin/proposals?status=accepted')).body.proposals).toHaveLength(1);
  });
});

describe('reports use real records and keep the numbers separate', () => {
  it('calculates invoiced, collected, expenses, receivables and profit estimate', async () => {
    const { fin, boss, clientId, db } = await world();
    const a = await issued(fin, clientId);                                       // 10,000 issued
    await fin.post(`/api/admin/invoices/${a.id}/payments`).set(O).send({ amount: '4000', paidOn: today(), method: 'upi' });
    await fin.post('/api/admin/invoices').set(O).send(invoice(clientId));        // draft: ignored
    const c = await issued(fin, clientId, { dueDate: '2020-01-01' });            // issued then voided: ignored
    await fin.post(`/api/admin/invoices/${c.id}/void`).set(O).send({ reason: 'Duplicate' });
    await fin.post('/api/admin/expenses').set(O).send({ category: 'hosting', amount: '1500', expenseDate: today() });
    await fin.post('/api/admin/expenses').set(O).send({ category: 'software', amount: '500', expenseDate: today(), paymentStatus: 'unpaid' });
    await fin.post('/api/admin/expenses').set(O).send({ category: 'hosting', amount: '999', expenseDate: '2020-01-01' }); // outside range
    const r = (await fin.get(`/api/admin/reports/finance?from=${today()}&to=${today()}`)).body;
    expect(r.range).toEqual({ from: today(), to: today() });
    expect(r.invoiced).toMatchObject({ amount: 10000, count: 1 });
    expect(r.collected).toMatchObject({ amount: 4000, count: 1 });
    expect(r.expenses).toMatchObject({ recorded: 2000, paid: 1500, unpaid: 500 });
    expect(r.outstandingReceivables).toMatchObject({ amount: 6000, invoices: 1, overdueAmount: 0 });
    expect(r.profitEstimate.amount).toBe(2000);
    expect(r.profitEstimate.note).toMatch(/estimate/i);
    expect((await fin.get('/api/admin/reports/finance?from=2026-05-02&to=2026-05-01')).status).toBe(400);
    expect((await fin.get('/api/admin/reports/finance?from=nope')).status).toBe(400);
    const dash = (await fin.get('/api/admin/dashboard/finance')).body;
    expect(dash.outstandingReceivables.amount).toBe(6000);
    const out = (await fin.get('/api/admin/reports/outstanding')).body.invoices;
    expect(out).toHaveLength(1); expect(out[0]).toMatchObject({ number: a.number, outstanding: 6000 });
    await db.query(`UPDATE payments SET voided_at = now()`);
    expect((await boss.get(`/api/admin/reports/finance?from=${today()}&to=${today()}`)).body.collected.amount).toBe(0);
  });
  it('reports lead conversion for the chosen range', async () => {
    const { boss, mgr } = await world();
    const id = (await boss.post('/api/admin/leads').set(O).send({ name: 'Ravi Shah', phone: '9876543210', service: 'Other' })).body.id;
    await boss.post('/api/admin/leads').set(O).send({ name: 'Second Lead', phone: '9876543211', service: 'Other' });
    await boss.post(`/api/admin/leads/${id}/convert`).set(O);
    const r = (await mgr.get(`/api/admin/reports/sales?from=${today()}&to=${today()}`)).body;
    expect(r.leads).toMatchObject({ created: 2, convertedToClients: 1, conversionPercent: 50 });
    expect(r.range).toEqual({ from: today(), to: today() });
  });
});
