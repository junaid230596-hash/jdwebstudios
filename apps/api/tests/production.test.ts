import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { productionProblems, type ProdEnv } from '../src/prodcheck.js';
import { ORIGIN, PASSWORD, addUser, setup } from './helpers.js';

const good: ProdEnv = { NODE_ENV: 'production', DATABASE_URL: 'postgres://u:p@db.example/app', DATABASE_SSL: 'auto', CORS_ORIGINS: 'https://admin.jdwebstudios.com,https://portal.jdwebstudios.com',
  PUBLIC_ORIGINS: 'https://jdwebstudios.com,https://www.jdwebstudios.com', ADMIN_URL: 'https://admin.jdwebstudios.com', PORTAL_URL: 'https://portal.jdwebstudios.com', TRUST_PROXY: 1 };

describe('production start-up checks', () => {
  it('accepts a correct production configuration and ignores development', () => {
    expect(productionProblems(good)).toEqual([]);
    expect(productionProblems({ ...good, NODE_ENV: 'development', CORS_ORIGINS: 'http://localhost:5174', TRUST_PROXY: 0, DATABASE_URL: '' })).toEqual([]);
  });
  it('refuses unsafe production settings', () => {
    const has = (o: Partial<ProdEnv>, text: RegExp) => expect(productionProblems({ ...good, ...o }).join(' ')).toMatch(text);
    has({ DATABASE_URL: '' }, /DATABASE_URL/);
    has({ CORS_ORIGINS: 'http://admin.jdwebstudios.com' }, /CORS_ORIGINS/);
    has({ CORS_ORIGINS: 'https://admin.jdwebstudios.com/' }, /trailing slash/);
    has({ CORS_ORIGINS: 'https://localhost:5174' }, /localhost/);
    has({ PUBLIC_ORIGINS: '' }, /PUBLIC_ORIGINS is empty/);
    has({ PUBLIC_ORIGINS: 'https://jdwebstudios.com/path' }, /PUBLIC_ORIGINS/);
    has({ ADMIN_URL: 'http://localhost:5174' }, /ADMIN_URL/);
    has({ PORTAL_URL: 'https://portal.jdwebstudios.com/' }, /PORTAL_URL/);
    has({ TRUST_PROXY: 0 }, /TRUST_PROXY/);
  });
});

describe('CORS: apps and the public website are treated differently', () => {
  const pre = (app: any, path: string, origin: string, method = 'POST') => request(app).options(path).set('Origin', origin).set('Access-Control-Request-Method', method).set('Access-Control-Request-Headers', 'content-type');
  const PUBLIC = 'http://localhost:5190';
  it('lets the apps use credentialed routes', async () => {
    const { app } = await setup();
    const r = await pre(app, '/api/auth/login', ORIGIN);
    expect(r.headers['access-control-allow-origin']).toBe(ORIGIN); expect(r.headers['access-control-allow-credentials']).toBe('true');
    expect((await pre(app, '/api/admin/leads', ORIGIN, 'PATCH')).headers['access-control-allow-methods']).toContain('PATCH');
  });
  it('gives the public website only the public endpoints, and never cookies', async () => {
    const { app } = await setup();
    const ok = await pre(app, '/api/leads', PUBLIC);
    expect(ok.headers['access-control-allow-origin']).toBe(PUBLIC); expect(ok.headers['access-control-allow-credentials']).toBeUndefined();
    expect((await pre(app, '/api/public/products', PUBLIC, 'GET')).headers['access-control-allow-origin']).toBe(PUBLIC);
    for (const path of ['/api/auth/login', '/api/admin/leads', '/api/portal/me']) expect((await pre(app, path, PUBLIC)).headers['access-control-allow-origin'], path).toBeUndefined();
    const get = await request(app).get('/api/admin/ping').set('Origin', PUBLIC);
    expect(get.headers['access-control-allow-origin']).toBeUndefined();
  });
  it('gives unknown sites nothing', async () => {
    const { app } = await setup();
    for (const path of ['/api/leads', '/api/auth/login', '/api/public/products']) expect((await pre(app, path, 'https://evil.example')).headers['access-control-allow-origin'], path).toBeUndefined();
  });
});

describe('health, cookies and logging', () => {
  afterEach(() => vi.restoreAllMocks());
  it('reports database readiness without detail', async () => {
    const { app } = await setup();
    expect((await request(app).get('/api/health')).body.status).toBe('ok');
    expect((await request(app).get('/api/health/db')).body).toEqual({ status: 'ok' });
    const down = createApp({ db: { query: async () => { throw new Error('connect ECONNREFUSED 10.0.0.5:5432 password=secret'); }, transaction: async () => { throw new Error('x'); } } });
    const r = await request(down).get('/api/health/db');
    expect(r.status).toBe(503); expect(JSON.stringify(r.body)).toBe('{"status":"unavailable"}');
    expect((await request(createApp()).get('/api/health/db')).status).toBe(503);
  });
  it('sets Secure cookies and HSTS when told it is in production', async () => {
    const { db } = await setup(); await addUser(db, { email: 'boss@example.com', roles: ['founder'] });
    const app = createApp({ db, secureCookie: true });
    const res = await request(app).post('/api/auth/login').set('Origin', ORIGIN).send({ email: 'boss@example.com', password: PASSWORD });
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/Secure/); expect(cookie).toMatch(/HttpOnly/); expect(cookie).toMatch(/SameSite=Strict/);
    expect(res.headers['strict-transport-security']).toContain('max-age=');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
  it('writes one access-log line per request without query strings, bodies or cookies', async () => {
    const lines: string[] = []; vi.spyOn(console, 'log').mockImplementation((s: string) => { lines.push(String(s)); });
    const app = createApp({ accessLog: true });
    await request(app).get('/api/health?token=SUPERSECRET').set('Cookie', 'jdws_session=COOKIEVALUE');
    await request(app).post('/api/auth/login').set('Origin', ORIGIN).send({ email: 'a@b.example', password: 'PASSWORDVALUE' });
    expect(lines[1]).toContain('"p":"/api/auth/login"');
    const all = lines.join('\n');
    expect(lines.length).toBe(2); expect(JSON.parse(lines[0])).toMatchObject({ m: 'GET', p: '/api/health', s: 200 }); expect(JSON.parse(lines[0]).ip).toBeTruthy();
    for (const secret of ['SUPERSECRET', 'COOKIEVALUE', 'PASSWORDVALUE', 'a@b.example']) expect(all).not.toContain(secret);
  });
});
