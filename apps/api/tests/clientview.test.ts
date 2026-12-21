import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('client overview', () => {
  it('totals what a client owes and hides sections from people without access', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    const c = (await db.query(`INSERT INTO clients (name) VALUES ('Acme') RETURNING id`)).rows[0].id;
    await db.query(`INSERT INTO projects (client_id, name) VALUES ($1, 'Site')`, [c]);
    const inv = (await db.query(`INSERT INTO invoices (client_id, status, number, subtotal_paise, total_paise, issue_date, due_date) VALUES ($1, 'issued', 'INV-1', 100000, 100000, '2026-01-01', '2026-01-10') RETURNING id`, [c])).rows[0].id;
    await db.query(`INSERT INTO payments (invoice_id, amount_paise, method, receipt_number, paid_on) VALUES ($1, 40000, 'upi', 'R-1', '2026-01-05')`, [inv]);
    const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email: 'f@example.com', password: PASSWORD });
    const o = (await a.get(`/api/admin/clients/${c}/overview`)).body;
    expect(o.money).toEqual({ invoiced: 1000, collected: 400, outstanding: 600, overdue: 1 });
    expect(o.projects[0].name).toBe('Site');
    expect((await a.get('/api/admin/clients/999999/overview')).status).toBe(404);
  });
});
