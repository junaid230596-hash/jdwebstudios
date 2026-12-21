import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('AI access', () => {
  it('lets a scoped key read events and propose, never act, and logs every call', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    const ai = (await db.query(`INSERT INTO workforce_profiles (worker_type, display_name, status, provider, model_name) VALUES ('ai','Report assistant','active','anthropic','claude') RETURNING id`)).rows[0].id;
    const boss = request.agent(app); await boss.post('/api/auth/login').set('Origin', ORIGIN).send({ email: 'f@example.com', password: PASSWORD });
    const key = (await boss.post('/api/admin/ai/keys').set('Origin', ORIGIN).send({ profileId: ai, scopes: ['events.read', 'proposals.write'] })).body.key;
    expect(key).toMatch(/^jdai_[0-9a-f]{10}_/);
    const bearer = { Authorization: `Bearer ${key}` };
    await db.query(`INSERT INTO leads (name, email, message, service_interest, stage_id) VALUES ('Asha', 'a@example.com', 'Need a website for my shop please', 'website', (SELECT id FROM pipeline_stages WHERE key = 'new_lead'))`);
    const ev = (await request(app).get('/api/ai/events').set(bearer)).body.events;
    expect(ev[0]).toMatchObject({ type: 'lead.created' }); expect(JSON.stringify(ev)).not.toContain('Asha');
    expect((await request(app).get('/api/ai/summary').set(bearer)).status).toBe(403);
    expect((await request(app).get('/api/ai/events')).status).toBe(401);
    const pr = (await request(app).post('/api/ai/proposals').set(bearer).send({ requestType: 'external_communication', actionKey: 'email.send', title: 'Send quote to Asha', details: 'Draft attached' })).body;
    expect(pr.status).toBe('pending');
    const pending = (await boss.get('/api/admin/group/approvals')).body.approvals[0];
    expect(pending.requested_by_name).toBe('Report assistant (AI)');
    expect((await request(app).get(`/api/ai/proposals/${pr.id}`).set(bearer)).body.status).toBe('pending');
    const keyId = (await boss.get('/api/admin/ai/keys')).body.keys[0].id;
    expect((await boss.post(`/api/admin/ai/keys/${keyId}/revoke`).set('Origin', ORIGIN)).status).toBe(200);
    expect((await request(app).get('/api/ai/events').set(bearer)).status).toBe(401);
    const log = (await boss.get('/api/admin/ai/activity')).body.activity; expect(log.length).toBeGreaterThanOrEqual(4);
  });
});
