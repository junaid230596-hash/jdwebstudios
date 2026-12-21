import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('website analytics', () => {
  it('counts enquiries, conversions and content from real data only', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] }); await addUser(db, { email: 'n@example.com', roles: [] });
    const stage = async (k: string) => (await db.query('SELECT id FROM pipeline_stages WHERE key = $1', [k])).rows[0].id;
    const client = (await db.query(`INSERT INTO clients (name) VALUES ('Acme') RETURNING id`)).rows[0].id;
    const add = (name: string, service: string, source: string, st: string, conv: number | null, ago = '1 day') => db.query(`INSERT INTO leads (name, email, message, service_interest, source, stage_id, converted_client_id, created_at) VALUES ($1,$2,'Need a website for my business please',$3,$4,$5,$6, now() - $7::interval)`, [`Lead ${name}`, `${name}@example.com`, service, source, st, conv, ago]);
    const [nw, won] = [await stage('new_lead'), (await db.query('SELECT id FROM pipeline_stages WHERE is_won LIMIT 1')).rows[0].id];
    await add('a', 'website', 'website', nw, null); await add('b', 'website', 'website', won, client); await add('c', 'seo', 'referral', nw, null); await add('old', 'website', 'website', nw, null, '200 days');
    const login = async (email: string) => { const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD }); return a; };
    const boss = await login('f@example.com'); const nobody = await login('n@example.com');
    const r = (await boss.get('/api/admin/site/analytics?days=30')).body;
    expect(r.enquiries).toMatchObject({ total: 3, converted: 1, won: 1, conversionRate: 33.3 });
    expect(r.enquiries.byService).toEqual([{ name: 'website', count: 2 }, { name: 'seo', count: 1 }]);
    expect(r.enquiries.bySource[0]).toEqual({ name: 'website', count: 2 });
    expect((await boss.get('/api/admin/site/analytics?days=365')).body.enquiries.total).toBe(4);
    expect((await boss.get('/api/admin/site/analytics?days=7')).body.days).toBe(30);
    expect(r.notConnected).toContain('Visitors and page views'); expect(r.content.postsLive).toBe(0);
    expect((await nobody.get('/api/admin/site/analytics')).status).toBe(403);
  });
});
