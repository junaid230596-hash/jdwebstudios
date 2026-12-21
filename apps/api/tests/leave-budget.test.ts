import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('leave and project budget', () => {
  it('approval marks attendance without overwriting worked days, and a request is decided once', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    const f = await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    const p = (await db.query(`INSERT INTO workforce_profiles (user_id, worker_type, display_name, status) VALUES ($1, 'human', 'Founder', 'active') RETURNING id`, [(f as any).id ?? (f as any)])).rows[0].id;
    const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email: 'f@example.com', password: PASSWORD });
    await db.query(`INSERT INTO attendance_records (workforce_profile_id, work_date, status) VALUES ($1, '2027-01-11', 'present')`, [p]);
    expect((await a.post('/api/admin/leave').set('Origin', ORIGIN).send({ from: '2027-01-10', to: '2027-01-12' })).status).toBe(201);
    const id = (await a.get('/api/admin/leave/pending')).body.requests[0].id;
    expect((await a.post(`/api/admin/leave/${id}/decide`).set('Origin', ORIGIN).send({ decision: 'approved' })).status).toBe(200);
    expect((await a.post(`/api/admin/leave/${id}/decide`).set('Origin', ORIGIN).send({ decision: 'rejected' })).status).toBe(404);
    const days = (await db.query(`SELECT to_char(work_date,'DD') d, status FROM attendance_records ORDER BY work_date`)).rows;
    expect(days).toEqual([{ d: '10', status: 'leave' }, { d: '11', status: 'present' }, { d: '12', status: 'leave' }]);
    const c = (await db.query(`INSERT INTO clients (name) VALUES ('Acme') RETURNING id`)).rows[0].id;
    const pr = (await db.query(`INSERT INTO projects (client_id, name) VALUES ($1, 'Site') RETURNING id`, [c])).rows[0].id;
    await a.put(`/api/admin/projects/${pr}/budget`).set('Origin', ORIGIN).send({ amount: '50000' });
    expect((await a.get(`/api/admin/projects/${pr}/finance`)).body).toEqual({ budget: 50000, invoiced: 0, collected: 0 });
  });
});
