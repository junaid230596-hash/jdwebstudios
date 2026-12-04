import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN };
async function world() {
  const w = await setup(1000, 1000, { globalLimit: 100000 });
  await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] }); await addUser(w.db, { email: 'sales@example.com', roles: ['sales'] });
  await addUser(w.db, { email: 'client@example.com', userType: 'client' });
  return { ...w, boss: (await w.login('boss@example.com')).a, sales: (await w.login('sales@example.com')).a, client: (await w.login('client@example.com')).a };
}

describe('system settings', () => {
  it('requires sign-in, blocks clients, lets staff read, and lets only the founder change or see status', async () => {
    const { app, boss, sales, client } = await world();
    expect((await request(app).get('/api/admin/settings')).status).toBe(401);
    expect((await client.get('/api/admin/settings')).status).toBe(403);
    expect((await sales.get('/api/admin/settings')).status).toBe(200);
    expect((await sales.patch('/api/admin/settings').set(O).send({ 'company.display_name': 'X Co' })).status).toBe(403);
    expect((await sales.get('/api/admin/settings/status')).status).toBe(403);
    expect((await boss.get('/api/admin/settings/status')).status).toBe(200);
  });
  it('returns defaults, saves valid changes and audits the keys that changed', async () => {
    const { boss, db } = await world();
    const before = (await boss.get('/api/admin/settings')).body.settings; const v = (k: string) => before.find((s: any) => s.key === k).value;
    expect(v('company.display_name')).toBe('JD Web Studios'); expect(v('finance.default_currency')).toBe('INR');
    const r = await boss.patch('/api/admin/settings').set(O).send({ 'company.contact_email': 'hello@example.com', 'finance.default_payment_terms_days': '30' });
    expect(r.status).toBe(200);
    const after = (await boss.get('/api/admin/settings')).body.settings; expect(after.find((s: any) => s.key === 'finance.default_payment_terms_days').value).toBe('30');
    const log = (await db.query(`SELECT meta FROM audit_logs WHERE action = 'settings.updated'`)).rows[0]; expect(log.meta.keys.sort()).toEqual(['company.contact_email', 'finance.default_payment_terms_days']);
    expect(JSON.stringify(log.meta)).not.toContain('hello@example.com'); // values are not copied into the log
  });
  it('rejects unknown keys (so secrets cannot be stored), bad values and empty requests, saving nothing on error', async () => {
    const { boss, db } = await world();
    expect((await boss.patch('/api/admin/settings').set(O).send({ 'openai.api_key': 'sk-123' })).status).toBe(400);
    expect((await boss.patch('/api/admin/settings').set(O).send({})).status).toBe(400);
    const bad = await boss.patch('/api/admin/settings').set(O).send({ 'company.display_name': 'Fine Name', 'company.contact_email': 'not-an-email' });
    expect(bad.status).toBe(400); expect(bad.body.fields['company.contact_email']).toBeTruthy();
    expect((await boss.patch('/api/admin/settings').set(O).send({ 'finance.default_payment_terms_days': '999' })).status).toBe(400);
    expect((await boss.patch('/api/admin/settings').set(O).send({ 'company.website': 'javascript:alert(1)' })).status).toBe(400);
    expect((await db.query('SELECT count(*)::int AS n FROM system_settings')).rows[0].n).toBe(0);
  });
  it('rejects changes from a disallowed browser origin', async () => {
    const { boss } = await world();
    expect((await boss.patch('/api/admin/settings').set({ Origin: 'https://evil.example' }).send({ 'company.display_name': 'Hacked' })).status).toBe(403);
  });
  it('status shows connection facts only, never secrets', async () => {
    const { boss } = await world(); const s = (await boss.get('/api/admin/settings/status')).body;
    expect(s.emailProvider.connected).toBe(false); expect(s.aiProviders.connected).toBe(false); expect(typeof s.leadManagerEncryptionKey.configured).toBe('boolean');
    expect(JSON.stringify(s)).not.toMatch(/postgres:|secret|DATABASE_URL|sk-/i);
  });
});
