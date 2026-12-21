import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('department budget and goals', () => {
  it('saves them for managers and hides them from outsiders', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    await addUser(db, { email: 'n@example.com', roles: [] });
    const as = async (email: string) => { const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD }); return a; };
    const boss = await as('f@example.com'); const nobody = await as('n@example.com');
    const id = (await db.query(`SELECT id FROM divisions WHERE key = 'web'`)).rows[0].id; const url = `/api/admin/departments/${id}`;
    expect((await boss.put(`${url}/budget`).set('Origin', ORIGIN).send({ month: '2026-12', amount: '5000' })).status).toBe(200);
    expect((await boss.post(`${url}/goals`).set('Origin', ORIGIN).send({ title: 'Ship the new site' })).status).toBe(201);
    const plan = (await boss.get(`${url}/plan?month=2026-12`)).body;
    expect(plan.money).toEqual({ budget: 5000, spent: 0 });
    expect(plan.goals[0]).toMatchObject({ title: 'Ship the new site', status: 'active' });
    expect((await nobody.get(`${url}/plan`)).status).toBe(404);
  });
});
