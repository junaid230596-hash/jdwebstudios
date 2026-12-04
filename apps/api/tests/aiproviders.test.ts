import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN }; const KEY = 'sk-test-abcdefghijklmnopqrstuvwxyz1234';
async function world() {
  const w = await setup(1000, 1000, { globalLimit: 100000 });
  await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] }); await addUser(w.db, { email: 'sales@example.com', roles: ['sales'] }); await addUser(w.db, { email: 'client@example.com', userType: 'client' });
  const as = async (e: string) => (await w.login(`${e}@example.com`)).a;
  return { ...w, boss: await as('boss'), sales: await as('sales'), client: await as('client') };
}
const find = (r: any, p: string) => r.body.providers.find((x: any) => x.provider === p);

describe('AI provider settings', () => {
  it('is founder-only and starts with three providers, all off and without keys', async () => {
    const { app, boss, sales, client } = await world();
    expect((await request(app).get('/api/admin/ai-providers')).status).toBe(401); expect((await sales.get('/api/admin/ai-providers')).status).toBe(403); expect((await client.get('/api/admin/ai-providers')).status).toBe(403);
    expect((await sales.put('/api/admin/ai-providers/openai/key').set(O).send({ apiKey: KEY })).status).toBe(403);
    const r = await boss.get('/api/admin/ai-providers'); expect(r.status).toBe(200); expect(r.body.providers.map((p: any) => p.provider).sort()).toEqual(['anthropic', 'openai', 'other']);
    for (const p of r.body.providers) expect(p).toMatchObject({ enabled: false, hasKey: false }); expect(r.body.notes.join(' ')).toMatch(/not tested/);
  });
  it('stores a key encrypted, never returns it, and shows only the last four characters', async () => {
    const { boss, db } = await world();
    expect((await boss.put('/api/admin/ai-providers/openai/key').set(O).send({ apiKey: KEY })).status).toBe(200);
    const g = await boss.get('/api/admin/ai-providers'); const o = find(g, 'openai'); expect(o).toMatchObject({ hasKey: true, keyLast4: '1234' });
    expect(JSON.stringify(g.body)).not.toContain(KEY); expect(JSON.stringify(g.body)).not.toContain('abcdefghijkl');
    const row = (await db.query(`SELECT api_key_enc FROM ai_provider_settings WHERE provider = 'openai'`)).rows[0].api_key_enc; expect(row.startsWith('v1:')).toBe(true); expect(row).not.toContain('abcdefghijkl');
    const logs = JSON.stringify((await db.query(`SELECT meta, action, entity_id FROM audit_logs WHERE action LIKE 'ai_provider.%'`)).rows); expect(logs).toContain('ai_provider.key_set'); expect(logs).not.toContain('abcdefghijkl');
    expect(find(await boss.get('/api/admin/ai-providers'), 'anthropic').hasKey).toBe(false); // other providers untouched
  });
  it('rejects bad keys and unknown providers', async () => {
    const { boss } = await world(); const put = (p: string, b: object) => boss.put(`/api/admin/ai-providers/${p}/key`).set(O).send(b);
    expect((await put('openai', { apiKey: 'short' })).status).toBe(400); expect((await put('openai', { apiKey: 'has a space in it 1234567890' })).status).toBe(400); expect((await put('openai', { apiKey: 'x'.repeat(401) })).status).toBe(400);
    expect((await put('openai', { apiKey: KEY, extra: 1 })).status).toBe(400); expect((await put('mystery', { apiKey: KEY })).status).toBe(404); expect((await put('openai', {})).status).toBe(400);
    expect((await boss.put('/api/admin/ai-providers/openai/key').set({ Origin: 'https://evil.example' }).send({ apiKey: KEY })).status).toBe(403);
  });
  it('cannot enable a provider without a key; removing the key switches it off', async () => {
    const { boss } = await world(); const patch = (p: string, b: object) => boss.patch(`/api/admin/ai-providers/${p}`).set(O).send(b);
    expect((await patch('anthropic', { enabled: true })).status).toBe(400);
    await boss.put('/api/admin/ai-providers/anthropic/key').set(O).send({ apiKey: KEY }); expect((await patch('anthropic', { enabled: true, defaultModel: 'claude-sonnet-5-5', monthlyLimit: '2500.50' })).status).toBe(200);
    expect(find(await boss.get('/api/admin/ai-providers'), 'anthropic')).toMatchObject({ enabled: true, defaultModel: 'claude-sonnet-5-5', monthlyLimit: 2500.5 });
    expect((await boss.delete('/api/admin/ai-providers/anthropic/key').set(O)).status).toBe(200); expect(find(await boss.get('/api/admin/ai-providers'), 'anthropic')).toMatchObject({ enabled: false, hasKey: false, keyLast4: null });
  });
  it('validates model, limit, names and unknown fields; only "other" can be renamed', async () => {
    const { boss } = await world(); const patch = (p: string, b: object) => boss.patch(`/api/admin/ai-providers/${p}`).set(O).send(b);
    expect((await patch('openai', { defaultModel: 'bad model!' })).status).toBe(400); expect((await patch('openai', { monthlyLimit: '-5' })).status).toBe(400); expect((await patch('openai', { monthlyLimit: 'abc' })).status).toBe(400);
    expect((await patch('openai', { humanApprovalRequired: false })).status).toBe(400); expect((await patch('openai', {})).status).toBe(400); expect((await patch('openai', { displayName: 'Mine' })).status).toBe(400);
    expect((await patch('other', { displayName: 'Mistral' })).status).toBe(200); expect((await patch('nope', { enabled: false })).status).toBe(404);
    expect((await patch('openai', { defaultModel: 'gpt-5.1', monthlyLimit: '' })).status).toBe(200);
  });
  it('System Settings status reports saved keys honestly without claiming a connection', async () => {
    const { boss } = await world(); expect((await boss.get('/api/admin/settings/status')).body.aiProviders).toMatchObject({ connected: false, keysSaved: 0 });
    await boss.put('/api/admin/ai-providers/openai/key').set(O).send({ apiKey: KEY }); const a = (await boss.get('/api/admin/settings/status')).body.aiProviders; expect(a).toMatchObject({ connected: false, keysSaved: 1 }); expect(a.note).toMatch(/Nothing in JD Central calls/); expect(JSON.stringify(a)).not.toContain(KEY);
  });
});
