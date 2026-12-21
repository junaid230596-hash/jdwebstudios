import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('task comments', () => {
  it('saves and lists comments, and refuses staff without project access', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    await addUser(db, { email: 'n@example.com', roles: [] });
    const c = (await db.query(`INSERT INTO clients (name) VALUES ('Acme') RETURNING id`)).rows[0].id;
    const p = (await db.query(`INSERT INTO projects (client_id, name) VALUES ($1, 'Site') RETURNING id`, [c])).rows[0].id;
    const t = (await db.query(`INSERT INTO tasks (project_id, title) VALUES ($1, 'Write copy') RETURNING id`, [p])).rows[0].id;
    const as = async (email: string) => { const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD }); return a; };
    const boss = await as('f@example.com'); const nobody = await as('n@example.com');
    expect((await boss.post(`/api/admin/tasks/${t}/comments`).set('Origin', ORIGIN).send({ body: 'Draft is ready' })).status).toBe(201);
    expect((await boss.post(`/api/admin/tasks/${t}/comments`).set('Origin', ORIGIN).send({ body: '  ' })).status).toBe(400);
    expect((await boss.get(`/api/admin/tasks/${t}/comments`)).body.comments[0]).toMatchObject({ body: 'Draft is ready' });
    expect((await nobody.get(`/api/admin/tasks/${t}/comments`)).status).toBe(403);
  });
});
