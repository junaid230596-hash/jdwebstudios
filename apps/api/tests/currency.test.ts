import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('foreign currency invoices', () => {
  it('converts to rupees at the rate entered, keeps the original, and leaves every rupee total correct', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 }); await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    const cl = (await db.query(`INSERT INTO clients (name) VALUES ('Overseas Ltd') RETURNING id`)).rows[0].id;
    const boss = request.agent(app); await boss.post('/api/auth/login').set('Origin', ORIGIN).send({ email: 'f@example.com', password: PASSWORD });
    const send = (m: 'post' | 'put', url: string, b: object = {}) => boss[m](`/api/admin${url}`).set('Origin', ORIGIN).send(b);
    const body = { clientId: cl, currency: 'USD', fxRate: '83.25', taxRatePercent: 18, discount: '10', items: [{ description: 'Design', quantity: '2', unitPrice: '100' }, { description: 'Hosting', quantity: '1', unitPrice: '50.50' }] };
    expect((await send('post', '/invoices', { ...body, fxRate: '' })).status).toBe(400);
    expect((await send('post', '/invoices', { ...body, fxRate: '0' })).status).toBe(400);
    expect((await send('post', '/invoices', { ...body, currency: 'JPY' })).status).toBe(400);
    const id = (await send('post', '/invoices', body)).body.id;
    const d = (await boss.get(`/api/admin/invoices/${id}`)).body;
    expect(d.invoice).toMatchObject({ currency: 'USD', fxRate: 83.25, subtotal: 20854.13, discount: 832.5, tax: 3603.89, total: 23625.52, originalTotal: 283.79, originalDiscount: 10 });
    expect(d.items[0]).toMatchObject({ unitPrice: 8325, originalUnitPrice: 100 }); expect(d.items[1]).toMatchObject({ unitPrice: 4204.13, originalUnitPrice: 50.5 });
    expect((await send('put', `/invoices/${id}`, { ...body, fxRate: '84' })).status).toBe(200);
    expect((await boss.get(`/api/admin/invoices/${id}`)).body.invoice).toMatchObject({ total: 23838.36, fxRate: 84, originalTotal: 283.79 });
    const issued = await send('post', `/invoices/${id}/issue`); expect(issued.status).toBe(200);
    expect((await send('put', `/invoices/${id}`, { ...body, fxRate: '90' })).status).toBe(409);
    const total = (await boss.get(`/api/admin/invoices/${id}`)).body.invoice.total;
    await send('post', `/invoices/${id}/payments`, { amount: String(total - 100), method: 'bank_transfer', paidOn: '2026-12-01' });
    expect((await boss.get(`/api/admin/invoices/${id}`)).body.invoice).toMatchObject({ outstanding: 100, paymentState: 'partial', currency: 'USD' });
    const inr = (await send('post', '/invoices', { clientId: cl, items: [{ description: 'Local work', quantity: '1', unitPrice: '1000' }] })).body.id;
    expect((await boss.get(`/api/admin/invoices/${inr}`)).body.invoice).toMatchObject({ currency: 'INR', fxRate: null, originalTotal: null, total: 1000 });
    const rows = (await db.query(`SELECT currency, fx_rate_micro, total_paise FROM invoices ORDER BY id`)).rows; expect(Number(rows[0].fx_rate_micro)).toBe(84_000_000); expect(rows[1].currency).toBe('INR');
  });
});
