import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('cash flow report', () => {
  it('counts payments in, paid expenses out and unpaid invoices still due', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    const c = (await db.query(`INSERT INTO clients (name) VALUES ('Acme') RETURNING id`)).rows[0].id;
    const inv = (await db.query(`INSERT INTO invoices (client_id, status, number, subtotal_paise, total_paise, issue_date, due_date) VALUES ($1,'issued','INV-1',100000,100000,'2026-01-01','2026-01-10') RETURNING id`, [c])).rows[0].id;
    await db.query(`INSERT INTO payments (invoice_id, amount_paise, method, receipt_number, paid_on) VALUES ($1, 40000, 'upi', 'R-1', (now() AT TIME ZONE 'Asia/Kolkata')::date)`, [inv]);
    await db.query(`INSERT INTO expenses (category, amount_paise, expense_date, payment_status) VALUES ('hosting', 10000, (now() AT TIME ZONE 'Asia/Kolkata')::date, 'paid'), ('software', 5000, (now() AT TIME ZONE 'Asia/Kolkata')::date, 'unpaid')`);
    const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email: 'f@example.com', password: PASSWORD });
    const r = (await a.get('/api/admin/reports/cash-flow?months=3')).body;
    expect(r.months).toHaveLength(3);
    expect(r.months[2]).toMatchObject({ in: 400, out: 100, net: 300 });
    expect(r.receivables).toEqual([{ bucket: 'overdue', amount: 600, invoices: 1 }]);
    expect(r.unpaidExpenses).toBe(50);
  });
});
