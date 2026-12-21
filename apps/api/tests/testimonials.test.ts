import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('testimonials', () => {
  it('allows one per client, shows only approved ones publicly, and locks them once approved', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    const cu = await addUser(db, { email: 'c@example.com', userType: 'client' });
    const cl = (await db.query(`INSERT INTO clients (name) VALUES ('Acme') RETURNING id`)).rows[0].id;
    await db.query('INSERT INTO client_users (user_id, client_id) VALUES ($1,$2)', [(cu as any).id ?? cu, cl]);
    const as = async (email: string) => { const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD }); return a; };
    const boss = await as('f@example.com'); const client = await as('c@example.com');
    const send = (body: string) => client.post('/api/portal/testimonial').set('Origin', ORIGIN).send({ authorName: 'Asha', authorRole: 'Owner, Acme', body });
    const pub = async () => (await request(app).get('/api/public/testimonials')).body.testimonials;
    expect((await send('Short')).status).toBe(400);
    expect((await send('They built our website quickly and clearly.')).status).toBe(201);
    expect((await send('They built our website quickly, clearly and well.')).status).toBe(201);
    expect(await pub()).toEqual([]);
    const list = (await boss.get('/api/admin/testimonials')).body.testimonials; expect(list).toHaveLength(1);
    expect((await boss.post(`/api/admin/testimonials/${list[0].id}/decide`).set('Origin', ORIGIN).send({ decision: 'approved' })).status).toBe(200);
    expect(await pub()).toEqual([{ author: 'Asha', role: 'Owner, Acme', body: 'They built our website quickly, clearly and well.', rating: null, featured: false, logo: null }]);
    expect((await send('Trying to change it after it went live today.')).status).toBe(409);
  });
});

describe('testimonial manager', () => {
  it('lets staff edit, rate, order, feature and archive testimonials', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 }); await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    const boss = request.agent(app); await boss.post('/api/auth/login').set('Origin', ORIGIN).send({ email: 'f@example.com', password: PASSWORD });
    const mk = async (n: string, order: number) => { const c = (await db.query(`INSERT INTO clients (name) VALUES ($1) RETURNING id`, [n])).rows[0].id; return (await db.query(`INSERT INTO testimonials (client_id, author_name, body, status, sort_order, decided_at) VALUES ($1,$2,'A long enough testimonial about the work done.','approved',$3, now()) RETURNING id`, [c, n, order])).rows[0].id; };
    const a = await mk('Alpha', 20); const b = await mk('Beta', 10);
    const pub = async () => (await request(app).get('/api/public/testimonials')).body.testimonials;
    expect((await pub()).map((t: any) => t.author)).toEqual(['Beta', 'Alpha']);
    const patch = (id: number, b2: object) => boss.patch(`/api/admin/testimonials/${id}`).set('Origin', ORIGIN).send(b2);
    expect((await patch(a, { author: 'Alpha Corrected', role: 'Owner', body: 'Corrected wording of the testimonial text.', rating: 5, order: 1, featured: true, logo: 'media/logo-abc123.png' })).status).toBe(200);
    expect((await patch(a, { author: 'Alpha', body: 'Corrected wording of the testimonial text.', rating: 9 })).status).toBe(400);
    expect((await patch(a, { author: 'Alpha', body: 'Corrected wording of the testimonial text.', logo: 'javascript:alert(1)' })).status).toBe(400);
    expect((await pub())[0]).toMatchObject({ author: 'Alpha Corrected', rating: 5, featured: true, logo: 'media/logo-abc123.png' });
    expect((await boss.post(`/api/admin/testimonials/${b}/decide`).set('Origin', ORIGIN).send({ decision: 'archived' })).status).toBe(200);
    expect((await pub()).map((t: any) => t.author)).toEqual(['Alpha Corrected']);
    expect((await boss.get('/api/admin/testimonials')).body.testimonials.find((t: any) => t.id === Number(b))).toMatchObject({ status: 'archived' });
  });
});
