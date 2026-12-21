import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('help articles and support analytics', () => {
  it('keeps drafts private, publishes only on approval, and unpublishes on edit', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] }); const cu = await addUser(db, { email: 'c@example.com', userType: 'client' });
    const cl = (await db.query(`INSERT INTO clients (name) VALUES ('Acme') RETURNING id`)).rows[0].id;
    await db.query('INSERT INTO client_users (user_id, client_id) VALUES ($1,$2)', [(cu as any).id ?? cu, cl]);
    const as = async (email: string) => { const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD }); return a; };
    const boss = await as('f@example.com'); const client = await as('c@example.com');
    const id = (await boss.post('/api/admin/kb').set('Origin', ORIGIN).send({ title: 'Reset your password', body: 'Use the link on the sign in page.' })).body.id;
    const seen = async () => (await client.get('/api/portal/knowledge')).body.articles ?? [];
    expect(await seen()).toEqual([]);
    expect((await boss.post(`/api/admin/kb/${id}/publish`).set('Origin', ORIGIN).send({})).status).toBe(200);
    expect((await seen()).map((a: any) => a.title)).toEqual(['Reset your password']);
    await boss.patch(`/api/admin/kb/${id}`).set('Origin', ORIGIN).send({ title: 'Reset your password', body: 'Changed text.' });
    expect(await seen()).toEqual([]);
    const a = (await boss.get('/api/admin/support/analytics')).body;
    expect(a).toMatchObject({ open: 0, new30: 0, hoursToFirstReply: null });
  });
});
