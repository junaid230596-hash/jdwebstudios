import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('contracts', () => {
  it('saves a contract, refuses unsafe links and bad dates, and updates status', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    const c = (await db.query(`INSERT INTO clients (name) VALUES ('Acme') RETURNING id`)).rows[0].id;
    const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email: 'f@example.com', password: PASSWORD });
    const post = (b: object) => a.post(`/api/admin/clients/${c}/contracts`).set('Origin', ORIGIN).send(b);
    expect((await post({ title: 'Website AMC', status: 'active', startDate: '2027-01-01', endDate: '2027-12-31', value: '120000', signedUrl: 'https://example.com/signed.pdf' })).status).toBe(201);
    expect((await post({ title: 'Bad link', signedUrl: 'javascript:alert(1)' })).status).toBe(400);
    expect((await post({ title: 'Backwards', startDate: '2027-02-01', endDate: '2027-01-01' })).status).toBe(400);
    const list = (await a.get(`/api/admin/clients/${c}/contracts`)).body.contracts;
    expect(list).toHaveLength(1); expect(list[0]).toMatchObject({ title: 'Website AMC', value: 120000 });
    expect((await a.patch(`/api/admin/contracts/${list[0].id}`).set('Origin', ORIGIN).send({ status: 'terminated' })).status).toBe(200);
    expect((await a.get('/api/admin/alerts')).status).toBe(200);
  });
});
