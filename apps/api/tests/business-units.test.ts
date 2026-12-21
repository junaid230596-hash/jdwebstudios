import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN };
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

async function world() {
  const w = await setup(1000, 1000, { globalLimit: 100000 });
  for (const [e, role] of [['boss', 'founder'], ['fin', 'finance'], ['sales', 'sales']] as const) await addUser(w.db, { email: `${e}@example.com`, roles: [role] });
  const as = async (e: string) => (await w.login(`${e}@example.com`)).a; const boss = await as('boss'), fin = await as('fin'), sales = await as('sales');
  const clientId = (await boss.post('/api/admin/clients').set(O).send({ name: 'Acme Traders' })).body.id as number;
  const unit = async (key: string) => Number((await w.db.query('SELECT id FROM business_units WHERE key = $1', [key])).rows[0].id);
  const dept = async (key: string) => Number((await w.db.query('SELECT id FROM divisions WHERE key = $1', [key])).rows[0].id);
  return { ...w, boss, fin, sales, clientId, unit, dept };
}
async function issue(fin: any, clientId: number, amount: string, extra: object = {}, pay?: string) {
  const id = (await fin.post('/api/admin/invoices').set(O).send({ clientId, items: [{ description: 'Work', quantity: 1, unitPrice: amount }], ...extra })).body.id;
  await fin.post(`/api/admin/invoices/${id}/issue`).set(O);
  if (pay) await fin.post(`/api/admin/invoices/${id}/payments`).set(O).send({ amount: pay, paidOn: today(), method: 'upi' });
  return id as number;
}

describe('business units and departments', () => {
  it('links the three seeded service departments to the agency and nothing else', async () => {
    const { boss, db, unit } = await world(); const agency = await unit('agency');
    const rows = (await db.query('SELECT key, business_unit_id FROM divisions WHERE key IN (\'ai\', \'marketing\', \'web\') ORDER BY key')).rows;
    expect(rows.map((r: any) => [r.key, Number(r.business_unit_id)])).toEqual([['ai', agency], ['marketing', agency], ['web', agency]]);
    const list = (await boss.get('/api/admin/departments')).body.departments; expect(list.filter((d: any) => ['ai', 'marketing', 'web'].includes(d.key)).every((d: any) => d.businessUnitName === 'JD Web Studios Agency')).toBe(true);
    const units = (await boss.get('/api/admin/business-units')).body.businessUnits; expect(units.map((u: any) => u.key)).toEqual(['agency', 'blinxot']);
  });
  it('lets managers link a department to a business unit (or clear it), refuses unknown units, and audits the change', async () => {
    const { boss, sales, db, unit } = await world(); const blinxot = await unit('blinxot');
    const c = await boss.post('/api/admin/departments').set(O).send({ name: 'Blinxot Product', businessUnitId: blinxot }); expect(c.status).toBe(201);
    expect((await boss.get('/api/admin/departments')).body.departments.find((d: any) => d.name === 'Blinxot Product')).toMatchObject({ businessUnitId: blinxot, businessUnitName: 'Blinxot' });
    expect((await boss.post('/api/admin/departments').set(O).send({ name: 'Ghost unit', businessUnitId: 9999 })).status).toBe(400);
    expect((await boss.patch(`/api/admin/departments/${c.body.id}`).set(O).send({ businessUnitId: null })).status).toBe(200);
    expect((await db.query('SELECT business_unit_id FROM divisions WHERE id = $1', [c.body.id])).rows[0].business_unit_id).toBeNull();
    expect((await boss.patch(`/api/admin/departments/${c.body.id}`).set(O).send({ businessUnitId: 9999 })).status).toBe(400);
    expect((await sales.post('/api/admin/departments').set(O).send({ name: 'Nope', businessUnitId: blinxot })).status).toBe(403);
    expect((await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'department.updated'`)).rows[0].n).toBeGreaterThan(0);
  });
});

describe('reports by business unit', () => {
  it('splits invoiced, collected, expenses, receivables and recurring income by unit, and the rows add up to the overall totals', async () => {
    const { boss, fin, db, clientId, unit, dept } = await world(); const blinxot = await unit('blinxot'); const web = await dept('web');
    const bx = (await boss.post('/api/admin/departments').set(O).send({ name: 'Blinxot Operations', businessUnitId: blinxot })).body.id as number;
    await issue(fin, clientId, '10000', { divisionId: web }, '4000');     // agency: invoiced 10000, collected 4000
    await issue(fin, clientId, '3000', { divisionId: bx }, '3000');       // blinxot: invoiced 3000, collected 3000 (fully paid)
    await issue(fin, clientId, '500', {}, '100');                          // no department: not assigned: invoiced 500, collected 100
    await fin.post('/api/admin/expenses').set(O).send({ category: 'hosting', amount: '1500', expenseDate: today(), divisionId: web });
    await fin.post('/api/admin/expenses').set(O).send({ category: 'software', amount: '200', expenseDate: today(), divisionId: bx });
    await fin.post('/api/admin/expenses').set(O).send({ category: 'other', amount: '50', expenseDate: today() });
    await fin.post('/api/admin/recurring').set(O).send({ clientId, divisionId: web, name: 'Care plan', amount: '1000', interval: 'monthly', startDate: today() });
    await fin.post('/api/admin/recurring').set(O).send({ clientId, divisionId: bx, name: 'Seats', amount: '600', interval: 'yearly', startDate: today() });
    const r = (await boss.get(`/api/admin/reports/finance/by-unit?from=${today()}&to=${today()}`)).body;
    const by = Object.fromEntries(r.rows.map((x: any) => [x.businessUnit.name, x.figures]));
    expect(by['JD Web Studios Agency']).toMatchObject({ invoiced: 10000, collected: 4000, expenses: 1500, outstandingReceivables: 6000, contractedMonthly: 1000, profitEstimate: 2500 });
    expect(by['Blinxot']).toMatchObject({ invoiced: 3000, collected: 3000, expenses: 200, outstandingReceivables: 0, contractedMonthly: 50, profitEstimate: 2800 });
    expect(by['Not assigned']).toMatchObject({ invoiced: 500, collected: 100, expenses: 50, outstandingReceivables: 400, contractedMonthly: 0, profitEstimate: 50 });
    for (const k of ['invoiced', 'collected', 'expenses', 'outstandingReceivables', 'contractedMonthly', 'profitEstimate'])
      expect(r.rows.reduce((a: number, x: any) => a + x.figures[k], 0), k).toBeCloseTo(r.overall[k], 2);
    expect(r.note).toMatch(/Blinxot subscription income is recorded in Blinxot/); void db;
  });
  it('filters the finance report, dashboard, outstanding list and sales report by unit, or "none"', async () => {
    const { boss, fin, clientId, unit, dept } = await world(); const agency = await unit('agency'); const web = await dept('web');
    const bx = (await boss.post('/api/admin/departments').set(O).send({ name: 'Blinxot Operations', businessUnitId: await unit('blinxot') })).body.id as number;
    await issue(fin, clientId, '10000', { divisionId: web }); await issue(fin, clientId, '3000', { divisionId: bx }); await issue(fin, clientId, '500');
    await boss.post('/api/admin/projects').set(O).send({ clientId, name: 'Shop', divisionId: web, status: 'active' }); await boss.post('/api/admin/projects').set(O).send({ clientId, name: 'App', divisionId: bx, status: 'active' });
    const get = async (p: string) => (await boss.get(`/api/admin/${p}`)).body; const f = (u: string) => `from=${today()}&to=${today()}&businessUnitId=${u}`;
    expect((await get(`reports/finance?${f(String(agency))}`)).invoiced.amount).toBe(10000); expect((await get(`reports/finance?${f('none')}`)).invoiced.amount).toBe(500); expect((await get(`reports/finance?${f('')}`)).invoiced.amount).toBe(13500);
    expect((await get(`dashboard/finance?businessUnitId=${agency}`)).projects.active).toBe(1); expect((await get('dashboard/finance')).projects.active).toBe(2);
    expect((await get(`reports/outstanding?businessUnitId=none`)).invoices.length).toBe(1); expect((await get('reports/outstanding')).invoices.length).toBe(3);
    expect((await get(`reports/sales?${f(String(agency))}`)).projects.byStatus).toEqual({ active: 1 });
    for (const bad of ['abc', '99999', '-1', '1;DROP TABLE x']) expect((await boss.get(`/api/admin/reports/finance?businessUnitId=${encodeURIComponent(bad)}`)).status, bad).toBe(400);
  });
  it('keeps the same permissions: finance and reports only, nothing for sales staff or anonymous callers', async () => {
    const { app, sales } = await world();
    expect((await request(app).get('/api/admin/reports/finance/by-unit')).status).toBe(401); expect((await sales.get('/api/admin/reports/finance/by-unit')).status).toBe(403);
    expect((await sales.get('/api/admin/business-units')).status).toBe(200); // names only, for pickers
  });
});
