import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';

/** Reads every route the app has registered, so a route added later without a guard is caught automatically. */
function collectRoutes(app: any): { method: string; path: string }[] {
  const out: { method: string; path: string }[] = [];
  const mountOf = (layer: any) => {
    const src = layer.regexp.source.replace(/^\^/, '').replace(/\\\/\?\(\?=\\\/\|\$\)$/, '').replace(/\\\//g, '/');
    return src === '' || src === '/?' ? '' : src;
  };
  const walk = (stack: any[], prefix: string) => {
    for (const layer of stack) {
      if (layer.route) for (const m of Object.keys(layer.route.methods)) out.push({ method: m.toUpperCase(), path: prefix + layer.route.path });
      else if (layer.name === 'router' && layer.handle?.stack) walk(layer.handle.stack, prefix + mountOf(layer));
    }
  };
  walk(app._router.stack, '');
  return out.filter((r) => r.path.startsWith('/api/'));
}
const fill = (p: string) => p.replace(/:(\w+)/g, (_m, n) => (/userId$/i.test(n) ? '00000000-0000-4000-8000-000000000001' : '1'));

/** Routes that are meant to answer without a session. Everything else must refuse anonymous callers. */
const PUBLIC = new Set(['GET /api/health', 'GET /api/health/db', 'POST /api/leads', 'GET /api/public/products', 'GET /api/public/testimonials', 'GET /api/public/site-content', 'GET /api/public/blog', 'GET /api/public/site-items', 'GET /api/public/media/:filename', 'POST /api/portal/invite-info', 'POST /api/portal/accept-invite',
  'POST /api/auth/login', 'POST /api/auth/logout', 'POST /api/auth/forgot', 'POST /api/auth/reset', 'POST /api/integrations/metrics', 'POST /api/lm/intake']);
/** Admin routes that any signed-in staff member may use (they show only names or the person's own departments). */
const ANY_STAFF = new Set(['GET /api/admin/ping', 'GET /api/admin/departments/:id/plan', 'GET /api/admin/search', 'GET /api/admin/alerts', 'GET /api/admin/trend', 'GET /api/admin/team', 'GET /api/admin/department-options', 'GET /api/admin/departments', 'GET /api/admin/departments/:id', 'GET /api/admin/business-units', 'GET /api/admin/settings']);
/** Auth routes that need a session but work for staff and clients alike. */
const ANY_SESSION = new Set(['GET /api/auth/me', 'POST /api/auth/change-password', 'POST /api/auth/2fa/setup', 'POST /api/auth/2fa/enable', 'POST /api/auth/2fa/disable']);

async function world() {
  const w = await setup(10_000, 10_000, { globalLimit: 100_000, leadLimit: 10_000, ticketLimit: 10_000 });
  await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] });
  await addUser(w.db, { email: 'norole@example.com', roles: [] });                // internal account with no permissions at all
  const cl = (await w.db.query(`INSERT INTO clients (name) VALUES ('Acme') RETURNING id`)).rows[0].id;
  const cu = await addUser(w.db, { email: 'client@example.com', userType: 'client' });
  await w.db.query('INSERT INTO client_users (user_id, client_id) VALUES ($1,$2)', [cu, cl]);
  const as = async (e: string) => (await w.login(`${e}@example.com`)).a;
  return { ...w, boss: await as('boss'), norole: await as('norole'), client: await as('client'), routes: collectRoutes(w.app) };
}
const call = (a: any, r: { method: string; path: string }) => {
  const m = r.method.toLowerCase(); let q = a[m](fill(r.path));
  if (m !== 'get' && m !== 'head') q = q.set('Origin', ORIGIN).send({});
  return q;
};
const id = (r: { method: string; path: string }) => `${r.method} ${r.path.replace(/(.)\/$/, '$1')}`;

describe('access-control matrix over every route', () => {
  it('finds the whole API (so the checks below really cover everything)', async () => {
    const { routes } = await world();
    const by = (p: string) => routes.filter((r) => r.path.startsWith(p)).length;
    expect(routes.length).toBeGreaterThanOrEqual(110);
    expect(by('/api/admin')).toBeGreaterThanOrEqual(85); expect(by('/api/portal')).toBeGreaterThanOrEqual(15); expect(by('/api/auth')).toBe(9);
    console.log(`routes found: ${routes.length} (admin ${by('/api/admin')}, portal ${by('/api/portal')}, auth ${by('/api/auth')}, other ${routes.length - by('/api/admin') - by('/api/portal') - by('/api/auth')})`);
  });

  it('refuses anonymous callers on every route that is not deliberately public', async () => {
    const { app, routes } = await world(); const wrong: string[] = [];
    for (const r of routes.filter((r) => !PUBLIC.has(id(r)))) { const res = await call(request(app), r); if (res.status !== 401) wrong.push(`${id(r)} -> ${res.status}`); }
    expect(wrong).toEqual([]);
  });

  it('refuses staff with no permissions on every admin route except the few meant for any staff member', async () => {
    const { norole, routes } = await world(); const wrong: string[] = []; let checked = 0;
    for (const r of routes.filter((r) => r.path.startsWith('/api/admin'))) {
      const res = await call(norole, r); checked++;
      const fine = ANY_STAFF.has(id(r)) ? [200, 404] : [403];
      if (!fine.includes(res.status)) wrong.push(`${id(r)} -> ${res.status}`);
    }
    expect(checked).toBeGreaterThanOrEqual(85); expect(wrong).toEqual([]);
  });

  it('keeps client accounts out of every admin route', async () => {
    const { client, routes } = await world(); const wrong: string[] = [];
    for (const r of routes.filter((r) => r.path.startsWith('/api/admin'))) { const res = await call(client, r); if (res.status !== 403) wrong.push(`${id(r)} -> ${res.status}`); }
    expect(wrong).toEqual([]);
  });

  it('keeps staff (even the founder) out of every portal route', async () => {
    const { boss, norole, routes } = await world(); const wrong: string[] = [];
    for (const r of routes.filter((r) => r.path.startsWith('/api/portal') && !PUBLIC.has(id(r))))
      for (const [who, a] of [['founder', boss], ['no-role staff', norole]] as const) { const res = await call(a, r); if (res.status !== 403) wrong.push(`${who} ${id(r)} -> ${res.status}`); }
    expect(wrong).toEqual([]);
  });

  it('lets the founder reach every admin route (nothing is accidentally locked for everyone, and nothing crashes)', async () => {
    const { boss, routes } = await world(); const wrong: string[] = [];
    for (const r of routes.filter((r) => r.path.startsWith('/api/admin'))) { const res = await call(boss, r); if (res.status === 401 || res.status === 403 || res.status >= 500) wrong.push(`${id(r)} -> ${res.status}`); }
    expect(wrong).toEqual([]);
  });

  it('answers 503-free, JSON, and without leaking internals for unknown API paths', async () => {
    const { app } = await world();
    const r = await request(app).get('/api/does-not-exist'); expect(r.status).toBe(404); expect(r.headers['content-type']).toContain('json'); expect(JSON.stringify(r.body)).not.toMatch(/express|stack|node_modules/i);
    expect(ANY_SESSION.size).toBe(5);
  });
});
