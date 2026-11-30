import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, PASSWORD, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN };
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const tokenOf = (link: string) => new URL(link).searchParams.get('token')!;

async function world() {
  const w = await setup();
  await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] });
  await addUser(w.db, { email: 'sup@example.com', roles: ['support'] });
  await addUser(w.db, { email: 'sales@example.com', roles: ['sales'] });
  const staff = async (e: string) => (await w.login(`${e}@example.com`)).a;
  const [boss, sup, sales] = [await staff('boss'), await staff('sup'), await staff('sales')];
  const mkClient = async (name: string) => (await boss.post('/api/admin/clients').set(O).send({ name, company: `${name} Ltd` })).body.id as number;
  const A = await mkClient('Alpha'); const B = await mkClient('Bravo');
  const portalUser = async (clientId: number, email: string) => {
    const inv = await boss.post(`/api/admin/clients/${clientId}/portal/invites`).set(O).send({ email });
    const acc = await request(w.app).post('/api/portal/accept-invite').set(O).send({ token: tokenOf(inv.body.link), fullName: 'Client Person', password: PASSWORD });
    if (acc.status !== 201) throw new Error('accept failed ' + JSON.stringify(acc.body));
    return (await w.login(email)).a;
  };
  const a1 = await portalUser(A, 'a1@alpha.example'); const b1 = await portalUser(B, 'b1@bravo.example');
  return { ...w, boss, sup, sales, A, B, a1, b1, portalUser };
}

/** Realistic data for both clients, created through the staff API. */
async function seed(w: Awaited<ReturnType<typeof world>>) {
  const { boss, sup, A, B } = w;
  const mk = async (clientId: number, tag: string) => {
    const proj = (await boss.post('/api/admin/projects').set(O).send({ clientId, name: `${tag} website`, status: 'active', internalNotes: `${tag}-SECRET-NOTE`, dueDate: '2030-01-01' })).body.id as number;
    const hidden = (await boss.post('/api/admin/projects').set(O).send({ clientId, name: `${tag} hidden project`, internalNotes: `${tag}-HIDDEN` })).body.id as number;
    await boss.patch(`/api/admin/projects/${hidden}`).set(O).send({ clientVisible: false });
    await boss.post(`/api/admin/projects/${proj}/milestones`).set(O).send({ title: `${tag} design approved` });
    await boss.post(`/api/admin/projects/${proj}/tasks`).set(O).send({ title: `${tag}-INTERNAL-TASK` });
    const mkInv = async (amount: string) => { const id = (await boss.post('/api/admin/invoices').set(O).send({ clientId, projectId: proj, discount: '100', items: [{ description: `${tag} work`, quantity: 1, unitPrice: amount }] })).body.id as number; return id; };
    const issued = await mkInv('10000'); await boss.post(`/api/admin/invoices/${issued}/issue`).set(O);
    const pay = (await boss.post(`/api/admin/invoices/${issued}/payments`).set(O).send({ amount: '4000', paidOn: today(), method: 'upi' })).body.id;
    const voidedPay = (await boss.post(`/api/admin/invoices/${issued}/payments`).set(O).send({ amount: '50', paidOn: today(), method: 'cash' })).body.id;
    await boss.post(`/api/admin/payments/${voidedPay}/void`).set(O).send({ reason: 'typo in amount' });
    const draft = await mkInv('777'); const voided = await mkInv('888'); await boss.post(`/api/admin/invoices/${voided}/issue`).set(O); await boss.post(`/api/admin/invoices/${voided}/void`).set(O).send({ reason: 'internal reason XYZ' });
    const propDraft = (await boss.post('/api/admin/proposals').set(O).send({ clientId, title: `${tag} draft proposal` })).body.id as number;
    const propSent = (await boss.post('/api/admin/proposals').set(O).send({ clientId, title: `${tag} sent proposal`, amount: '50000', status: 'sent' })).body.id as number;
    await boss.post('/api/admin/recurring').set(O).send({ clientId, name: `${tag} care plan`, amount: '1000', interval: 'monthly', startDate: today() });
    await boss.post('/api/admin/recurring').set(O).send({ clientId, name: `${tag} old plan`, amount: '500', interval: 'monthly', startDate: today(), status: 'ended' });
    const doc = (await boss.post(`/api/admin/clients/${clientId}/documents`).set(O).send({ title: `${tag} brand guide`, url: `https://files.example/${tag}`, projectId: proj })).body.id as number;
    const ticket = (await sup.post('/api/admin/support/tickets').set(O).send({ clientId, subject: `${tag} question`, message: `${tag} hello from staff` })).body.id as number;
    await sup.post(`/api/admin/support/tickets/${ticket}/messages`).set(O).send({ body: `${tag}-INTERNAL-ONLY-NOTE`, internal: true });
    return { proj, hidden, issued, draft, voided, propDraft, propSent, doc, ticket, pay };
  };
  return { a: await mk(A, 'Alpha'), b: await mk(B, 'Bravo') };
}

describe('portal invitations and accounts', () => {
  it('runs the invite flow and signs the client in as a client account', async () => {
    const w = await world();
    const inv = await w.boss.post(`/api/admin/clients/${w.A}/portal/invites`).set(O).send({ email: 'New.Person@Alpha.example' });
    expect(inv.status).toBe(201); expect(inv.headers['cache-control']).toBe('no-store'); expect(inv.body.link).toContain('/invite?token=');
    const token = tokenOf(inv.body.link);
    const info = await request(w.app).post('/api/portal/invite-info').set(O).send({ token });
    expect(info.body).toMatchObject({ email: 'new.person@alpha.example', clientName: 'Alpha Ltd' });
    expect((await request(w.app).post('/api/portal/accept-invite').set(O).send({ token, fullName: 'N P', password: 'short1' })).status).toBe(400);
    expect((await request(w.app).post('/api/portal/accept-invite').set(O).send({ token: token.slice(0, -2) + 'xx', fullName: 'New Person', password: PASSWORD })).status).toBe(400);
    expect((await request(w.app).post('/api/portal/accept-invite').set(O).send({ token, fullName: 'New Person', password: PASSWORD })).status).toBe(201);
    expect((await request(w.app).post('/api/portal/accept-invite').set(O).send({ token, fullName: 'New Person', password: PASSWORD })).status).toBe(400);   // single use
    const { a, res } = await w.login('new.person@alpha.example');
    expect(res.status).toBe(200); expect(res.body.user.userType).toBe('client');
    expect((await a.get('/api/portal/me')).body).toMatchObject({ user: { fullName: 'New Person' }, client: { company: 'Alpha Ltd' } });
    expect((await w.db.query(`SELECT count(*)::int AS n FROM client_invites WHERE used_at IS NOT NULL`)).rows[0].n).toBe(3);
    const logs = (await w.boss.get('/api/admin/audit-logs')).body.logs.map((l: any) => l.action);
    expect(logs).toEqual(expect.arrayContaining(['client.invite_created', 'client.invite_accepted']));
  });
  it('rejects bad, expired, revoked, duplicate and unauthorised invitations', async () => {
    const w = await world();
    expect((await w.boss.post(`/api/admin/clients/${w.A}/portal/invites`).set(O).send({ email: 'not-an-email' })).status).toBe(400);
    expect((await w.boss.post(`/api/admin/clients/${w.A}/portal/invites`).set(O).send({ email: 'a1@alpha.example' })).status).toBe(409);   // already has an account
    expect((await w.boss.post('/api/admin/clients/9999/portal/invites').set(O).send({ email: 'x@y.example' })).status).toBe(404);
    expect((await w.sup.post(`/api/admin/clients/${w.A}/portal/invites`).set(O).send({ email: 'x@y.example' })).status).toBe(403);   // support staff cannot invite
    const inv = await w.boss.post(`/api/admin/clients/${w.A}/portal/invites`).set(O).send({ email: 'late@alpha.example' });
    await w.db.query(`UPDATE client_invites SET expires_at = now() - interval '1 minute'`);
    expect((await request(w.app).post('/api/portal/accept-invite').set(O).send({ token: tokenOf(inv.body.link), fullName: 'Late Person', password: PASSWORD })).status).toBe(400);
    const second = await w.boss.post(`/api/admin/clients/${w.A}/portal/invites`).set(O).send({ email: 'late@alpha.example' });
    const list = (await w.boss.get(`/api/admin/clients/${w.A}/portal`)).body;
    expect(list.invites).toHaveLength(1);
    expect((await w.boss.delete(`/api/admin/portal/invites/${list.invites[0].id}`).set(O)).status).toBe(200);
    expect((await request(w.app).post('/api/portal/accept-invite').set(O).send({ token: tokenOf(second.body.link), fullName: 'Late Person', password: PASSWORD })).status).toBe(400);
    expect(JSON.stringify(list)).not.toContain(tokenOf(second.body.link));   // the token is never listed
  });
});

describe('portal access boundaries', () => {
  const routes = ['/me', '/dashboard', '/projects', '/projects/1', '/invoices', '/invoices/1', '/proposals', '/proposals/1', '/plans', '/documents', '/tickets', '/tickets/1'];
  it('requires sign-in, and keeps staff out of the portal', async () => {
    const w = await world();
    for (const p of routes) expect((await request(w.app).get(`/api/portal${p}`)).status, p).toBe(401);
    for (const p of routes) { expect((await w.boss.get(`/api/portal${p}`)).status, `boss ${p}`).toBe(403); expect((await w.sup.get(`/api/portal${p}`)).status, `support ${p}`).toBe(403); }
  });
  it('keeps clients out of every admin route', async () => {
    const w = await world();
    for (const p of ['/clients', '/clients/1', `/clients/${w.A}/portal`, '/invoices', '/projects', '/proposals', '/support/tickets', '/support/tickets/1', '/recurring', '/products', '/departments', '/reports/finance', '/audit-logs', '/users', '/team', '/ping'])
      expect((await w.a1.get(`/api/admin${p}`)).status, p).toBe(403);
    expect((await w.a1.post(`/api/admin/clients/${w.A}/portal/invites`).set(O).send({ email: 'friend@x.example' })).status).toBe(403);
    expect((await w.a1.post(`/api/admin/clients/${w.A}/documents`).set(O).send({ title: 'Mine', url: 'https://x.example' })).status).toBe(403);
    expect((await w.a1.post('/api/admin/support/tickets').set(O).send({ clientId: w.A, subject: 'Hi there', message: 'x' })).status).toBe(403);
    expect((await w.a1.post('/api/admin/invoices').set(O).send({ clientId: w.A })).status).toBe(403);
  });
  it('rejects portal changes without an allowed Origin', async () => {
    const w = await world();
    expect((await w.a1.post('/api/portal/tickets').send({ subject: 'Hello there', message: 'x' })).status).toBe(403);
    expect((await w.a1.patch('/api/portal/profile').send({ fullName: 'Someone' })).status).toBe(403);
  });
});

describe('client data isolation', () => {
  it('shows each client only their own records in every list', async () => {
    const w = await world(); const d = await seed(w);
    const own = async (agent: any) => ({
      projects: (await agent.get('/api/portal/projects')).body.projects.map((x: any) => x.name),
      invoices: (await agent.get('/api/portal/invoices')).body.invoices.map((x: any) => x.id),
      proposals: (await agent.get('/api/portal/proposals')).body.proposals.map((x: any) => x.title),
      plans: (await agent.get('/api/portal/plans')).body.plans.map((x: any) => x.name),
      docs: (await agent.get('/api/portal/documents')).body.documents.map((x: any) => x.title),
      tickets: (await agent.get('/api/portal/tickets')).body.tickets.map((x: any) => x.subject),
    });
    const a = await own(w.a1); const b = await own(w.b1);
    expect(a).toEqual({ projects: ['Alpha website'], invoices: [d.a.issued], proposals: ['Alpha sent proposal'], plans: ['Alpha care plan'], docs: ['Alpha brand guide'], tickets: ['Alpha question'] });
    expect(b).toEqual({ projects: ['Bravo website'], invoices: [d.b.issued], proposals: ['Bravo sent proposal'], plans: ['Bravo care plan'], docs: ['Bravo brand guide'], tickets: ['Bravo question'] });
  });
  it('answers 404 (same as "missing") when a client guesses or edits another client\'s ids', async () => {
    const w = await world(); const d = await seed(w);
    for (const [path, id] of [['projects', d.a.proj], ['invoices', d.a.issued], ['proposals', d.a.propSent], ['tickets', d.a.ticket]] as const) {
      expect((await w.b1.get(`/api/portal/${path}/${id}`)).status, `${path}/${id}`).toBe(404);
      expect((await w.b1.get(`/api/portal/${path}/99999`)).status, `${path}/missing`).toBe(404);
      expect((await w.a1.get(`/api/portal/${path}/${id}`)).status, `own ${path}`).toBe(200);
    }
    for (const bad of ['0', '-1', 'abc', '1e3', '%20', '1%20OR%201=1', '99999999999999']) expect((await w.b1.get(`/api/portal/invoices/${bad}`)).status, bad).toBe(404);
    expect((await w.b1.post(`/api/portal/tickets/${d.a.ticket}/messages`).set(O).send({ body: 'sneaky' })).status).toBe(404);
    expect((await w.db.query(`SELECT count(*)::int AS n FROM ticket_messages WHERE body = 'sneaky'`)).rows[0].n).toBe(0);
  });
  it('ignores any client id supplied in the query string or body', async () => {
    const w = await world(); const d = await seed(w);
    expect((await w.b1.get(`/api/portal/projects?clientId=${w.A}`)).body.projects.map((x: any) => x.name)).toEqual(['Bravo website']);
    expect((await w.b1.get(`/api/portal/invoices?client_id=${w.A}&clientId=${w.A}`)).body.invoices.map((x: any) => x.id)).toEqual([d.b.issued]);
    const t = await w.b1.post('/api/portal/tickets').set(O).send({ subject: 'Please help', message: 'x', clientId: w.A });
    expect(t.status).toBe(400);   // unknown fields are refused
    const ok = await w.b1.post('/api/portal/tickets').set(O).send({ subject: 'Please help', message: 'x' });
    expect(Number((await w.db.query('SELECT client_id FROM support_tickets WHERE id = $1', [ok.body.id])).rows[0].client_id)).toEqual(w.B);
    expect((await w.b1.post('/api/portal/tickets').set(O).send({ subject: 'Wrong project', message: 'x', projectId: d.a.proj })).status).toBe(400);   // another client's project
    expect((await w.b1.post('/api/portal/tickets').set(O).send({ subject: 'Hidden project', message: 'x', projectId: d.b.hidden })).status).toBe(400);   // own but not shared
  });
  it('never exposes internal or draft information', async () => {
    const w = await world(); const d = await seed(w);
    expect((await w.a1.get(`/api/portal/invoices/${d.a.draft}`)).status).toBe(404);
    expect((await w.a1.get(`/api/portal/invoices/${d.a.voided}`)).status).toBe(404);
    expect((await w.a1.get(`/api/portal/proposals/${d.a.propDraft}`)).status).toBe(404);
    expect((await w.a1.get(`/api/portal/projects/${d.a.hidden}`)).status).toBe(404);
    const inv = (await w.a1.get(`/api/portal/invoices/${d.a.issued}`)).body;
    expect(inv.invoice).toMatchObject({ total: 9900, paid: 4000, outstanding: 5900, state: 'partial', number: 'INV-0001' });
    expect(inv.payments).toHaveLength(1);   // the voided payment is not shown
    expect(inv.payments[0].receiptNumber).toMatch(/^RCT-/);
    const everything = JSON.stringify([inv, (await w.a1.get(`/api/portal/projects/${d.a.proj}`)).body, (await w.a1.get('/api/portal/projects')).body, (await w.a1.get('/api/portal/invoices')).body,
      (await w.a1.get('/api/portal/dashboard')).body, (await w.a1.get('/api/portal/documents')).body, (await w.a1.get(`/api/portal/tickets/${d.a.ticket}`)).body, (await w.a1.get('/api/portal/plans')).body]);
    for (const secret of ['SECRET-NOTE', 'HIDDEN', 'INTERNAL-TASK', 'INTERNAL-ONLY-NOTE', 'internal reason', 'typo in amount', 'voidReason', 'createdBy', 'recordedBy', 'internalNotes', 'Bravo'])
      expect(everything, secret).not.toContain(secret);
    expect((await w.a1.get(`/api/portal/projects/${d.a.proj}`)).body.milestones).toHaveLength(1);
    const dash = (await w.a1.get('/api/portal/dashboard')).body;
    expect(dash).toMatchObject({ projects: { active: 1 }, invoices: { unpaid: 1, balanceDue: 5900 }, openTickets: 1 });
  });
  it('lets two people at the same company share that company\'s data only', async () => {
    const w = await world(); const d = await seed(w);
    const a2 = await w.portalUser(w.A, 'a2@alpha.example');
    expect((await a2.get(`/api/portal/invoices/${d.a.issued}`)).status).toBe(200);
    expect((await a2.get(`/api/portal/invoices/${d.b.issued}`)).status).toBe(404);
  });
});

describe('support tickets', () => {
  it('runs a conversation with hidden internal notes and sensible status changes', async () => {
    const w = await world();
    const t = await w.a1.post('/api/portal/tickets').set(O).send({ subject: 'Logo is blurry', message: 'The header logo looks blurry on my phone.', priority: 'high' });
    expect(t.status).toBe(201); const id = t.body.id;
    expect((await w.a1.post('/api/portal/tickets').set(O).send({ subject: 'x', message: '' })).status).toBe(400);
    const staff = (await w.sup.get(`/api/admin/support/tickets?status=active`)).body.tickets;
    expect(staff).toHaveLength(1); expect(staff[0]).toMatchObject({ subject: 'Logo is blurry', priority: 'high', status: 'open', clientName: 'Alpha Ltd' });
    expect((await w.sup.post(`/api/admin/support/tickets/${id}/messages`).set(O).send({ body: 'Looking into it now.' })).status).toBe(201);
    expect((await w.sup.post(`/api/admin/support/tickets/${id}/messages`).set(O).send({ body: 'CLIENT-MUST-NOT-SEE', internal: true })).status).toBe(201);
    const supUserId = (await w.db.query(`SELECT id FROM users WHERE email = 'sup@example.com'`)).rows[0].id;
    expect((await w.sup.patch(`/api/admin/support/tickets/${id}`).set(O).send({ assignedTo: supUserId, status: 'resolved', resolutionNotes: 'Uploaded sharper logo' })).status).toBe(200);
    let adminView = (await w.sup.get(`/api/admin/support/tickets/${id}`)).body;
    expect(adminView.ticket).toMatchObject({ status: 'resolved', assignedName: 'Test User' }); expect(adminView.ticket.resolvedAt).toBeTruthy(); expect(adminView.messages).toHaveLength(3);
    const clientView = (await w.a1.get(`/api/portal/tickets/${id}`)).body;
    expect(clientView.messages.map((m: any) => m.body)).toEqual(['The header logo looks blurry on my phone.', 'Looking into it now.']);
    expect(clientView.messages[1].author).toBe('JD Web Studios');
    expect(JSON.stringify(clientView)).not.toContain('CLIENT-MUST-NOT-SEE'); expect(JSON.stringify(clientView)).not.toContain('Uploaded sharper logo');
    expect((await w.a1.post(`/api/portal/tickets/${id}/messages`).set(O).send({ body: 'Still blurry on tablet.' })).status).toBe(201);   // reopens
    adminView = (await w.sup.get(`/api/admin/support/tickets/${id}`)).body; expect(adminView.ticket.status).toBe('open'); expect(adminView.ticket.resolvedAt).toBeNull();
    await w.sup.patch(`/api/admin/support/tickets/${id}`).set(O).send({ status: 'closed' });
    expect((await w.a1.post(`/api/portal/tickets/${id}/messages`).set(O).send({ body: 'one more thing' })).status).toBe(409);
    expect((await w.sup.post(`/api/admin/support/tickets/${id}/messages`).set(O).send({ body: 'late reply' })).status).toBe(409);
    expect((await w.sup.patch(`/api/admin/support/tickets/${id}`).set(O).send({ status: 'bogus' })).status).toBe(400);
    expect((await w.sup.patch(`/api/admin/support/tickets/${id}`).set(O).send({ assignedTo: '11111111-1111-1111-1111-111111111111' })).status).toBe(400);
    const logs = (await w.boss.get('/api/admin/audit-logs')).body.logs.map((l: any) => l.action);
    expect(logs).toEqual(expect.arrayContaining(['ticket.created', 'ticket.updated']));
  });
  it('limits staff access by permission and lets staff open tickets for clients', async () => {
    const w = await world();
    expect((await w.sales.get('/api/admin/support/tickets')).status).toBe(403);
    expect((await w.sup.post('/api/admin/support/tickets').set(O).send({ clientId: 9999, subject: 'Hello there', message: 'x' })).status).toBe(400);
    const mine = await w.sup.post('/api/admin/support/tickets').set(O).send({ clientId: w.A, subject: 'Renewal reminder', message: 'Your hosting renews soon.' });
    expect(mine.status).toBe(201);
    expect((await w.a1.get(`/api/portal/tickets/${mine.body.id}`)).body.messages[0]).toMatchObject({ from: 'staff', author: 'JD Web Studios' });
    expect((await w.b1.get(`/api/portal/tickets/${mine.body.id}`)).status).toBe(404);
  });
  it('rate limits message sending per hour', async () => {
    const w = await setup(); (w as any).app; // default limiter is generous; check the limiter exists by exhausting a tiny one
    const { createApp } = await import('../src/app.js'); const { PgLeadRepository } = await import('../src/leads.js');
    const app = createApp({ db: w.db, leadRepo: new PgLeadRepository(w.db), ticketLimit: 2, loginLimit: 100 });
    await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] });
    const boss = request.agent(app); await boss.post('/api/auth/login').set(O).send({ email: 'boss@example.com', password: PASSWORD });
    const cid = (await boss.post('/api/admin/clients').set(O).send({ name: 'Alpha' })).body.id;
    const inv = await boss.post(`/api/admin/clients/${cid}/portal/invites`).set(O).send({ email: 'c@alpha.example' });
    await request(app).post('/api/portal/accept-invite').set(O).send({ token: tokenOf(inv.body.link), fullName: 'Client C', password: PASSWORD });
    const c = request.agent(app); await c.post('/api/auth/login').set(O).send({ email: 'c@alpha.example', password: PASSWORD });
    expect((await c.post('/api/portal/tickets').set(O).send({ subject: 'First one', message: 'x' })).status).toBe(201);
    expect((await c.post('/api/portal/tickets').set(O).send({ subject: 'Second one', message: 'x' })).status).toBe(201);
    expect((await c.post('/api/portal/tickets').set(O).send({ subject: 'Third one', message: 'x' })).status).toBe(429);
  });
});

describe('account management, documents and profile', () => {
  it('deactivates portal users (ending their sessions) and issues one-time reset links', async () => {
    const w = await world();
    const uid = (await w.db.query(`SELECT id FROM users WHERE email = 'a1@alpha.example'`)).rows[0].id;
    expect((await w.sup.post(`/api/admin/portal/users/${uid}/reset-link`).set(O)).status).toBe(403);   // needs clients.write
    expect((await w.boss.post('/api/admin/portal/users/11111111-1111-1111-1111-111111111111/reset-link').set(O)).status).toBe(404);
    const staffId = (await w.db.query(`SELECT id FROM users WHERE email = 'sup@example.com'`)).rows[0].id;
    expect((await w.boss.post(`/api/admin/portal/users/${staffId}/reset-link`).set(O)).status).toBe(404);   // not a client account
    expect((await w.boss.patch(`/api/admin/portal/users/${staffId}/active`).set(O).send({ isActive: false })).status).toBe(404);
    expect((await w.a1.get('/api/portal/me')).status).toBe(200);
    expect((await w.boss.patch(`/api/admin/portal/users/${uid}/active`).set(O).send({ isActive: false })).status).toBe(200);
    expect((await w.a1.get('/api/portal/me')).status).toBe(401);
    expect((await w.login('a1@alpha.example')).res.status).toBe(401);
    expect((await w.boss.patch(`/api/admin/portal/users/${uid}/active`).set(O).send({ isActive: true })).status).toBe(200);
    const link = await w.boss.post(`/api/admin/portal/users/${uid}/reset-link`).set(O);
    expect(link.status).toBe(201); expect(link.body.link).toContain('/reset-password?token=');
    const token = tokenOf(link.body.link);
    expect((await request(w.app).post('/api/auth/reset').set(O).send({ token, newPassword: 'FreshPassword789' })).status).toBe(200);
    expect((await request(w.app).post('/api/auth/reset').set(O).send({ token, newPassword: 'FreshPassword000' })).status).toBe(400);
    expect((await w.login('a1@alpha.example', 'FreshPassword789')).res.status).toBe(200);
    const portal = (await w.boss.get(`/api/admin/clients/${w.A}/portal`)).body;
    expect(portal.users[0]).toMatchObject({ email: 'a1@alpha.example', isActive: true });
    expect(JSON.stringify(portal)).not.toMatch(/password|scrypt|token_hash/);
  });
  it('shares only https document links belonging to the right client and project', async () => {
    const w = await world();
    const post = (b: object) => w.boss.post(`/api/admin/clients/${w.A}/documents`).set(O).send(b);
    expect((await post({ title: 'Plain http', url: 'http://files.example/x' })).status).toBe(400);
    expect((await post({ title: 'Script', url: 'javascript:alert(1)' })).status).toBe(400);
    expect((await post({ title: 'X', url: 'https://files.example/x' })).status).toBe(400);   // title too short
    const bProj = (await w.boss.post('/api/admin/projects').set(O).send({ clientId: w.B, name: 'Bravo project' })).body.id;
    expect((await post({ title: 'Wrong project', url: 'https://files.example/x', projectId: bProj })).status).toBe(400);
    const ok = await post({ title: 'Brand guide', url: 'https://files.example/brand' }); expect(ok.status).toBe(201);
    expect((await w.a1.get('/api/portal/documents')).body.documents).toHaveLength(1);
    expect((await w.b1.get('/api/portal/documents')).body.documents).toHaveLength(0);
    expect((await w.boss.delete(`/api/admin/documents/${ok.body.id}`).set(O)).status).toBe(200);
    expect((await w.a1.get('/api/portal/documents')).body.documents).toHaveLength(0);
    expect((await w.boss.delete(`/api/admin/documents/${ok.body.id}`).set(O)).status).toBe(404);
  });
  it('lets a client update their name and change their password, and nothing else', async () => {
    const w = await world();
    expect((await w.a1.patch('/api/portal/profile').set(O).send({ fullName: 'Asha Mehta' })).status).toBe(200);
    expect((await w.a1.patch('/api/portal/profile').set(O).send({ fullName: 'Asha', email: 'hacker@x.example' })).status).toBe(400);
    expect((await w.a1.patch('/api/portal/profile').set(O).send({ fullName: 'A' })).status).toBe(400);
    expect((await w.a1.get('/api/portal/me')).body.user).toMatchObject({ fullName: 'Asha Mehta', email: 'a1@alpha.example' });
    expect((await w.a1.post('/api/auth/change-password').set(O).send({ currentPassword: PASSWORD, newPassword: 'BrandNewPass456' })).status).toBe(200);
    expect((await w.login('a1@alpha.example', 'BrandNewPass456')).res.status).toBe(200);
    expect((await w.login('a1@alpha.example', PASSWORD)).res.status).toBe(401);
  });
});
