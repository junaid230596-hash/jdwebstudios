import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN };
async function world() {
  const w = await setup(1000, 1000, { globalLimit: 100000 });
  await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] }); await addUser(w.db, { email: 'sales@example.com', roles: ['sales'] });
  await addUser(w.db, { email: 'fin@example.com', roles: ['finance'] }); await addUser(w.db, { email: 'client@example.com', userType: 'client' });
  const as = async (e: string) => (await w.login(`${e}@example.com`)).a;
  const lead = async (source: string, at: string, won = false) => {
    const stage = (await w.db.query(`SELECT id FROM pipeline_stages WHERE ${won ? 'is_won' : `key = 'new_lead'`} LIMIT 1`)).rows[0].id;
    await w.db.query(`INSERT INTO leads (name, email, service_interest, message, source, stage_id, created_at) VALUES ('Lead One','l@example.com','Business website','A long enough message',$1,$2,$3::timestamptz)`, [source, stage, at]);
  };
  const expense = async (cat: string, paise: number, voided = false) => (await w.db.query(`INSERT INTO expenses (category, amount_paise, expense_date, voided_at) VALUES ($1,$2,'2026-11-10',$3) RETURNING id`, [cat, paise, voided ? new Date() : null])).rows[0].id;
  return { ...w, boss: await as('boss'), sales: await as('sales'), fin: await as('fin'), client: await as('client'), lead, expense };
}
const camp = { name: 'Diwali offer', channel: 'paid_social', status: 'active', startDate: '2026-11-01', endDate: '2026-11-30', budget: '10000', trackingSource: 'diwali-offer' };

describe('marketing', () => {
  it('needs the right permission: read for sales, manage for the founder only, never for clients or finance staff', async () => {
    const { app, boss, sales, fin, client } = await world();
    expect((await request(app).get('/api/admin/marketing/campaigns')).status).toBe(401);
    expect((await client.get('/api/admin/marketing/campaigns')).status).toBe(403); expect((await fin.get('/api/admin/marketing/campaigns')).status).toBe(403);
    expect((await sales.get('/api/admin/marketing/campaigns')).status).toBe(200);
    expect((await sales.post('/api/admin/marketing/campaigns').set(O).send(camp)).status).toBe(403);
    expect((await sales.post('/api/admin/marketing/content').set(O).send({ title: 'Post', channel: 'blog', plannedDate: '2026-12-10' })).status).toBe(403);
    expect((await sales.post('/api/admin/marketing/seo').set(O).send({ keyword: 'web design udaipur', position: 12, recordedOn: '2026-11-01' })).status).toBe(403);
    expect((await boss.post('/api/admin/marketing/campaigns').set(O).send(camp)).status).toBe(201);
  });
  it('counts leads and won leads only from real rows with the campaign source, inside its dates', async () => {
    const { boss, lead } = await world();
    const id = (await boss.post('/api/admin/marketing/campaigns').set(O).send(camp)).body.id;
    await lead('diwali-offer', '2026-11-05T10:00:00Z'); await lead('DIWALI-OFFER', '2026-11-12T10:00:00Z', true); await lead('diwali-offer', '2026-10-31T10:00:00Z'); await lead('diwali-offer', '2026-12-01T10:00:00Z'); await lead('website', '2026-11-05T10:00:00Z'); await lead('other-source', '2026-11-05T10:00:00Z');
    const c = (await boss.get(`/api/admin/marketing/campaigns/${id}`)).body.campaign; expect(c.leads).toBe(2); expect(c.won).toBe(1);
    const nosrc = (await boss.post('/api/admin/marketing/campaigns').set(O).send({ name: 'Brand video', channel: 'content' })).body.id;
    const n = (await boss.get(`/api/admin/marketing/campaigns/${nosrc}`)).body.campaign; expect(n.leads).toBeNull(); expect(n.won).toBeNull(); expect(n.costPerLead).toBeNull(); // unknown, not an invented zero
  });
  it('computes spend and cost per lead from linked real expenses, ignores voided ones, and hides money from staff without finance access', async () => {
    const { boss, sales, db, lead, expense } = await world();
    const id = (await boss.post('/api/admin/marketing/campaigns').set(O).send(camp)).body.id; await lead('diwali-offer', '2026-11-05T10:00:00Z'); await lead('diwali-offer', '2026-11-06T10:00:00Z');
    const e1 = await expense('marketing', 300000); const e2 = await expense('marketing', 100000); const gone = await expense('marketing', 999900, true);
    expect((await boss.put(`/api/admin/marketing/expenses/${e1}/campaign`).set(O).send({ campaignId: id })).status).toBe(200); await boss.put(`/api/admin/marketing/expenses/${e2}/campaign`).set(O).send({ campaignId: id });
    expect((await boss.put(`/api/admin/marketing/expenses/${gone}/campaign`).set(O).send({ campaignId: id })).status).toBe(404); // voided expenses cannot be linked
    await db.query('UPDATE expenses SET campaign_id = $1 WHERE id = $2', [id, gone]); // even if one was linked before being voided
    const c = (await boss.get(`/api/admin/marketing/campaigns/${id}`)).body; expect(c.campaign).toMatchObject({ budget: 10000, spend: 4000, leads: 2, costPerLead: 2000 }); expect(c.expenses).toHaveLength(2);
    const s = (await sales.get(`/api/admin/marketing/campaigns/${id}`)).body; expect(s.campaign.leads).toBe(2); expect(s.campaign.spend).toBeUndefined(); expect(s.campaign.budget).toBeUndefined(); expect(s.expenses).toBeNull();
    expect((await sales.put(`/api/admin/marketing/expenses/${e1}/campaign`).set(O).send({ campaignId: null })).status).toBe(403);
    expect((await boss.put(`/api/admin/marketing/expenses/${e1}/campaign`).set(O).send({ campaignId: 99999 })).status).toBe(400);
    expect((await boss.get('/api/admin/marketing/unlinked-expenses')).body.expenses).toHaveLength(0);
  });
  it('validates campaigns: tracking source rules, unique source, dates, money, business unit and unknown fields', async () => {
    const { boss } = await world(); const post = (b: object) => boss.post('/api/admin/marketing/campaigns').set(O).send({ name: 'X Campaign', channel: 'email', ...b });
    expect((await post({ trackingSource: 'website' })).status).toBe(400); expect((await post({ trackingSource: 'Has Space' })).status).toBe(400);
    expect((await post({ trackingSource: 'spring-mail' })).status).toBe(201); expect((await post({ trackingSource: 'SPRING-MAIL' })).status).toBe(409);
    expect((await post({ startDate: '2026-12-10', endDate: '2026-12-01' })).status).toBe(400); expect((await post({ budget: '-5' })).status).toBe(400); expect((await post({ budget: '12.345' })).status).toBe(400);
    expect((await post({ businessUnitId: 9999 })).status).toBe(400); expect((await post({ channel: 'tv' })).status).toBe(400);
    const id = (await post({ name: 'Edit me' })).body.id;
    expect((await boss.patch(`/api/admin/marketing/campaigns/${id}`).set(O).send({ endDate: '2020-01-01', startDate: '2026-01-01' })).status).toBe(400);
    expect((await boss.patch(`/api/admin/marketing/campaigns/${id}`).set(O).send({ id: 5 })).status).toBe(400); expect((await boss.patch(`/api/admin/marketing/campaigns/${id}`).set(O).send({ status: 'completed' })).status).toBe(200);
    expect((await boss.patch(`/api/admin/marketing/campaigns/${id}`).set({ Origin: 'https://evil.example' }).send({ status: 'paused' })).status).toBe(403);
  });
  it('reports lead sources over Indian-day ranges from real leads, and names the campaign that owns a source', async () => {
    const { boss, sales, lead } = await world(); await boss.post('/api/admin/marketing/campaigns').set(O).send(camp);
    await lead('diwali-offer', '2026-11-05T10:00:00Z', true); await lead('website', '2026-11-05T10:00:00Z'); await lead('website', '2026-11-30T18:00:00Z'); await lead('website', '2026-11-30T19:00:00Z'); await lead('website', '2026-12-01T20:00:00Z'); // 18:00Z = 23:30 on 30 Nov in India (in range); 19:00Z = 00:30 on 1 Dec (out)
    const a = (await sales.get('/api/admin/marketing/acquisition?from=2026-11-01&to=2026-11-30')).body; expect(a.total).toBe(3);
    expect(a.sources.find((s: any) => s.source === 'diwali-offer')).toMatchObject({ leads: 1, won: 1, campaign: 'Diwali offer' }); expect(a.sources.find((s: any) => s.source === 'website').leads).toBe(2);
    expect((await sales.get('/api/admin/marketing/acquisition?from=2026-11-30&to=2026-11-01')).status).toBe(400); expect((await sales.get('/api/admin/marketing/acquisition?from=nope')).status).toBe(400);
  });
  it('plans content without posting anything, and checks campaign, owner, dates and links', async () => {
    const { boss, sales } = await world(); const cid = (await boss.post('/api/admin/marketing/campaigns').set(O).send(camp)).body.id;
    const ok = await boss.post('/api/admin/marketing/content').set(O).send({ title: 'Festive reel', channel: 'instagram', plannedDate: '2026-11-08', campaignId: cid }); expect(ok.status).toBe(201);
    expect((await boss.post('/api/admin/marketing/content').set(O).send({ title: 'Bad', channel: 'instagram', plannedDate: '2026-13-40' })).status).toBe(400);
    expect((await boss.post('/api/admin/marketing/content').set(O).send({ title: 'Bad', channel: 'blog', plannedDate: '2026-11-08', url: 'javascript:alert(1)' })).status).toBe(400);
    expect((await boss.post('/api/admin/marketing/content').set(O).send({ title: 'Bad', channel: 'blog', plannedDate: '2026-11-08', campaignId: 999 })).status).toBe(400);
    expect((await boss.patch(`/api/admin/marketing/content/${ok.body.id}`).set(O).send({ status: 'published', url: 'https://example.com/p' })).status).toBe(200);
    const l = (await sales.get('/api/admin/marketing/content?from=2026-11-01&to=2026-11-30')).body; expect(l.items).toHaveLength(1); expect(l.items[0]).toMatchObject({ status: 'published', campaignName: 'Diwali offer' }); expect(l.note).toMatch(/Nothing is posted/);
    expect((await boss.patch('/api/admin/marketing/content/9999').set(O).send({ status: 'ready' })).status).toBe(404);
  });
  it('records SEO positions by hand, shows the previous reading, refuses future dates and bad positions, and audits deletes', async () => {
    const { boss, sales, db } = await world(); const add = (b: object) => boss.post('/api/admin/marketing/seo').set(O).send({ keyword: 'web design udaipur', ...b });
    expect((await add({ position: 18, recordedOn: '2026-10-01' })).status).toBe(201); const id = (await add({ position: 9.5, recordedOn: '2026-11-01' })).body.id;
    expect((await add({ position: 0, recordedOn: '2026-11-01' })).status).toBe(400); expect((await add({ position: 5, recordedOn: '2099-01-01' })).status).toBe(400); expect((await add({ position: 5, recordedOn: '2026-11-01', pageUrl: 'ftp://x' })).status).toBe(400);
    const e = (await sales.get('/api/admin/marketing/seo')).body.entries; expect(e[0]).toMatchObject({ position: 9.5, previous: 18 }); expect(e[1].previous).toBeNull();
    expect((await sales.delete(`/api/admin/marketing/seo/${id}`).set(O)).status).toBe(403); expect((await boss.delete(`/api/admin/marketing/seo/${id}`).set(O)).status).toBe(200); expect((await boss.delete(`/api/admin/marketing/seo/${id}`).set(O)).status).toBe(404);
    expect((await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'marketing.seo_deleted'`)).rows[0].n).toBe(1);
  });
});
