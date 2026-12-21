import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('search and alerts', () => {
  it('finds records for the founder and nothing for staff without permission', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    await addUser(db, { email: 'n@example.com', roles: [] });
    await db.query(`INSERT INTO clients (name) VALUES ('Acme Traders')`);
    const as = async (email: string) => { const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD }); return a; };
    const boss = await as('f@example.com'); const nobody = await as('n@example.com');
    expect((await boss.get('/api/admin/search?q=acme')).body.results[0]).toMatchObject({ type: 'Client', label: 'Acme Traders' });
    expect((await nobody.get('/api/admin/search?q=acme')).body.results).toEqual([]);
    expect((await boss.get('/api/admin/trend')).body.months).toHaveLength(6);
    expect((await boss.get('/api/admin/alerts')).status).toBe(200);
  });
});
