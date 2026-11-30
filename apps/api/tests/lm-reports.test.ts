import { describe, it, expect } from 'vitest';
import { ORIGIN, addUser, setup } from './helpers.js';
import { csvCell, parseRange, todayIst } from '../src/lm/reports.js';

const O = { Origin: ORIGIN };
async function world() {
  const w = await setup(1000, 1000, { globalLimit: 100000, intakeLimit: 1000 });
  await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] }); await addUser(w.db, { email: 'sales@example.com', roles: ['sales'] }); await addUser(w.db, { email: 'fin@example.com', roles: ['finance'] });
  const boss = (await w.login('boss@example.com')).a; const sales = (await w.login('sales@example.com')).a; const fin = (await w.login('fin@example.com')).a;
  const mk = async (name: string, email?: string) => {
    const clientId = (await boss.post('/api/admin/clients').set(O).send({ name })).body.id;
    const id = (await boss.post('/api/admin/lm/workspaces').set(O).send({ clientId, name, slug: name.toLowerCase() })).body.id as number;
    let a: any = null;
    if (email) { const uid = await addUser(w.db, { email, userType: 'client' }); await w.db.query('INSERT INTO client_users (user_id, client_id) VALUES ($1,$2)', [uid, clientId]); a = (await w.login(email)).a; }
    return { id, clientId, a };
  };
  const lead = async (ws: number, o: { name?: string; at: string; stage?: string; source?: string; email?: string; message?: string; archived?: boolean; read?: boolean; followUp?: string; custom?: object }) =>
    Number((await w.db.query(`INSERT INTO lm_leads (workspace_id, stage_id, name, email, source, message, created_at, updated_at, archived_at, is_read, next_follow_up, custom)
      SELECT $1, id, $2, $3, $4, $5, $6::timestamptz, $6::timestamptz, $7, $8, $9, $10::jsonb FROM lm_stages WHERE workspace_id = $1 AND key = $11 RETURNING id`,
      [ws, o.name ?? 'Lead', o.email ?? `${Math.random().toString(36).slice(2)}@x.com`, o.source ?? 'api', o.message ?? null, o.at, o.archived ? o.at : null, o.read ?? false, o.followUp ?? null, JSON.stringify(o.custom ?? {}), o.stage ?? 'new'])).rows[0].id);
  return { ...w, boss, sales, fin, mk, lead };
}

describe('report helpers', () => {
  it('parses ranges, defaults to 30 days and refuses bad ones', () => {
    expect(parseRange({ from: '2026-11-01', to: '2026-11-30' })).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    const d = parseRange({}, new Date('2026-11-27T10:00:00Z')); expect(d).toEqual({ from: '2026-10-29', to: '2026-11-27' });
    expect(todayIst(new Date('2026-11-26T19:00:00Z'))).toBe('2026-11-27'); // 00:30 IST next day
    for (const q of [{ from: '2026-13-01' }, { from: 'yesterday' }, { from: '2026-02-30', to: '2026-03-01' }, { from: '2026-11-10', to: '2026-11-01' }, { from: '2024-01-01', to: '2026-01-01' }]) expect('error' in parseRange(q), JSON.stringify(q)).toBe(true);
  });
  it('makes spreadsheet-safe CSV cells', () => {
    expect(csvCell('plain')).toBe('plain'); expect(csvCell('a,b')).toBe('"a,b"'); expect(csvCell('say "hi"')).toBe('"say ""hi"""'); expect(csvCell('two\nlines')).toBe('"two\nlines"');
    for (const bad of ['=SUM(A1)', '+1', '-1', '@x', '\tx']) expect(csvCell(bad).replace(/^"/, '')[0], bad).toBe("'"); expect(csvCell(null)).toBe(''); expect(csvCell(5)).toBe('5');
  });
});

describe('lead manager reports', () => {
  it('counts by stage, source and Indian day, with inclusive boundaries and zero days filled', async () => {
    const { boss, mk, lead } = await world(); const a = await mk('Acme'); const b = await mk('Globex');
    await lead(a.id, { at: '2026-11-25T18:29:00Z', source: 'api' });                 // 25 Nov 23:59 IST: before the range
    await lead(a.id, { at: '2026-11-25T18:31:00Z', source: 'api' });                 // 26 Nov 00:01 IST: first day
    await lead(a.id, { at: '2026-11-26T10:00:00Z', source: 'embed_form', stage: 'won' });
    await lead(a.id, { at: '2026-11-28T18:29:00Z', source: 'embed_form', stage: 'lost' }); // 28 Nov 23:59 IST: last day
    await lead(a.id, { at: '2026-11-28T18:31:00Z', source: 'api' });                 // 29 Nov 00:01 IST: after
    await lead(a.id, { at: '2026-11-27T10:00:00Z', archived: true });                // archived: never counted
    await lead(b.id, { at: '2026-11-27T10:00:00Z', source: 'manual', stage: 'qualified' });
    const r = (await boss.get(`/api/admin/lm/reports?workspaceId=${a.id}&from=2026-11-26&to=2026-11-28`)).body;
    expect(r.summary).toMatchObject({ total: 3, won: 1, lost: 1, open: 1, conversionRate: 33.3 }); expect(r.workspace.name).toBe('Acme'); expect(r.workspaces).toBeUndefined();
    expect(r.byStage.map((s: any) => [s.key, s.count])).toEqual([['new', 1], ['won', 1], ['lost', 1]]);
    expect(r.bySource).toEqual([{ source: 'embed_form', count: 2 }, { source: 'api', count: 1 }]);
    expect(r.byDay).toEqual([{ day: '2026-11-26', count: 2 }, { day: '2026-11-27', count: 0 }, { day: '2026-11-28', count: 1 }]);
    const all = (await boss.get('/api/admin/lm/reports?from=2026-11-26&to=2026-11-28')).body;
    expect(all.summary.total).toBe(4); expect(all.workspaces.map((w: any) => [w.name, w.total, w.won])).toEqual([['Acme', 3, 1], ['Globex', 1, 0]]);
  });
  it('reports unread and due follow-ups right now regardless of the date range, and average first response time', async () => {
    const { boss, db, mk, lead } = await world(); const a = await mk('Acme');
    const l1 = await lead(a.id, { at: '2026-01-05T10:00:00Z', read: false, followUp: '2026-01-06T10:00:00Z' }); await lead(a.id, { at: '2026-01-05T10:00:00Z', read: true });
    const l2 = await lead(a.id, { at: '2026-11-26T04:00:00Z' }); const uid = (await db.query(`SELECT id FROM users WHERE email = 'boss@example.com'`)).rows[0].id;
    await db.query(`INSERT INTO lm_lead_activities (workspace_id, lead_id, user_id, type, body, created_at) VALUES ($1,$2,$3,'call','called','2026-11-26T06:00:00Z'),($1,$2,$3,'note','later','2026-11-26T09:00:00Z'),($1,$4,NULL,'system','auto','2026-11-26T05:00:00Z')`, [a.id, l2, uid, l1]);
    const r = (await boss.get(`/api/admin/lm/reports?workspaceId=${a.id}&from=2026-11-26&to=2026-11-26`)).body;
    expect(r.summary.total).toBe(1); expect(r.summary.avgFirstResponseHours).toBe(2); // first human activity 2 hours after arrival; system notes do not count
    expect(r.now).toEqual({ unread: 2, followUpsDue: 1 });
    expect((await boss.get(`/api/admin/lm/reports?workspaceId=${a.id}&from=2026-11-20&to=2026-11-21`)).body.summary).toMatchObject({ total: 0, conversionRate: null, avgFirstResponseHours: null });
  });
  it('validates input and permissions', async () => {
    const { boss, sales, fin, mk } = await world(); const a = await mk('Acme');
    expect((await fin.get('/api/admin/lm/reports')).status).toBe(403); expect((await sales.get('/api/admin/lm/reports')).status).toBe(200);
    expect((await boss.get('/api/admin/lm/reports?from=nope')).status).toBe(400); expect((await boss.get('/api/admin/lm/reports?from=2026-13-45')).status).toBe(400); // impossible date must be a 400, not a crash expect((await boss.get('/api/admin/lm/reports?workspaceId=9999')).status).toBe(404);
    expect((await boss.get(`/api/admin/lm/reports?workspaceId=${a.id}&from=2025-01-01&to=2026-11-27`)).status).toBe(400); // over a year
  });
  it('shows a client only their own numbers', async () => {
    const { mk, lead } = await world(); const a = await mk('Acme', 'u@acme.test'); const b = await mk('Globex', 'u@globex.test');
    await lead(a.id, { at: '2026-11-26T10:00:00Z' }); await lead(b.id, { at: '2026-11-26T10:00:00Z' }); await lead(b.id, { at: '2026-11-26T11:00:00Z' });
    expect((await a.a.get('/api/portal/lm/report?from=2026-11-26&to=2026-11-26')).body.summary.total).toBe(1);
    expect((await b.a.get('/api/portal/lm/report?from=2026-11-26&to=2026-11-26')).body.summary.total).toBe(2);
    expect((await a.a.get('/api/portal/lm/report?workspaceId=' + b.id + '&from=2026-11-26&to=2026-11-26')).body.summary.total).toBe(1); // the URL cannot pick another workspace
  });
});

describe('lead exports and approval', () => {
  it('lets the founder export at once, builds a safe CSV, and allows one download only', async () => {
    const { boss, db, mk, lead } = await world(); const a = await mk('Acme'); const b = await mk('Globex');
    await db.query(`INSERT INTO lm_custom_fields (workspace_id, key, label, field_type) VALUES ($1,'budget','Budget','number')`, [a.id]);
    await lead(a.id, { name: '=HYPERLINK("http://evil")', email: 'a@x.com', at: '2026-11-26T10:00:00Z', message: 'Hello, "world"\nsecond line', custom: { budget: 5000 } });
    await lead(a.id, { name: 'Ñandú Ríos', email: 'n@x.com', at: '2026-11-26T11:00:00Z' }); await lead(b.id, { name: 'Other client lead', at: '2026-11-26T11:00:00Z' }); await lead(a.id, { name: 'Outside range', at: '2026-10-01T10:00:00Z' });
    const url = `/api/admin/lm/workspaces/${a.id}/exports`; const req = await boss.post(url).set(O).send({ from: '2026-11-26', to: '2026-11-26' });
    expect(req.status).toBe(201); expect(req.body).toMatchObject({ status: 'ready', rows: 2 });
    const ap = (await db.query('SELECT request_type, status, decided_by FROM approval_requests')).rows[0]; expect(ap).toMatchObject({ request_type: 'data_access', status: 'approved' }); expect(ap.decided_by).toBeTruthy();
    const dl = await boss.get(`${url}/${req.body.id}/download`); expect(dl.status).toBe(200);
    expect(dl.headers['content-type']).toMatch(/text\/csv/); expect(dl.headers['content-disposition']).toContain('leads-acme-2026-11-26-to-2026-11-26.csv'); expect(dl.headers['cache-control']).toBe('no-store');
    const csv = dl.text; expect(csv.charCodeAt(0)).toBe(0xfeff); expect(csv).toContain('Received (IST),Name,Email'); expect(csv).toContain(',Budget\r\n');
    expect(csv).toContain("'=HYPERLINK"); expect(csv).not.toMatch(/(^|,)=HYPERLINK/m); expect(csv).toContain('"Hello, ""world""\nsecond line"'); expect(csv).toContain('Ñandú Ríos'); expect(csv).toContain(',5000');
    expect(csv).not.toContain('Other client lead'); expect(csv).not.toContain('Outside range'); expect(csv).toContain('2026-11-26 15:30'); // 10:00 UTC = 15:30 IST
    expect((await boss.get(`${url}/${req.body.id}/download`)).status).toBe(410);
    expect((await db.query(`SELECT action FROM audit_logs WHERE action LIKE 'leadmanager.export%' ORDER BY id`)).rows.map((r: any) => r.action)).toEqual(['leadmanager.export_requested', 'leadmanager.export_downloaded']);
    expect((await boss.post(url).set(O).send({ from: '2026-01-01', to: '2026-01-02' })).status).toBe(400); // nothing to export
    expect((await boss.post(url).set(O).send({ from: '2026-11-26', to: '2026-11-26', extra: 1 })).status).toBe(400);
  });
  it('makes other staff wait for the founder, and honours rejection, expiry and ownership', async () => {
    const { boss, sales, db, mk, lead } = await world(); const a = await mk('Acme'); await lead(a.id, { at: '2026-11-26T10:00:00Z' });
    const url = `/api/admin/lm/workspaces/${a.id}/exports`; const body = { from: '2026-11-26', to: '2026-11-26' };
    expect((await sales.post(url).set(O).send(body)).status).toBe(403); // no export permission
    await db.query(`INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.key = 'sales' AND p.key = 'leadmanager.export' ON CONFLICT DO NOTHING`);
    const r1 = await sales.post(url).set(O).send(body); expect(r1.body.status).toBe('waiting'); expect((await sales.get(`${url}/${r1.body.id}/download`)).status).toBe(409);
    const ap1 = Number((await db.query('SELECT approval_id FROM lm_export_requests WHERE id = $1', [r1.body.id])).rows[0].approval_id);
    expect((await boss.get('/api/admin/group/approvals')).body.approvals.some((x: any) => Number(x.id) === ap1 && x.request_type === 'data_access' && /Lead export: Acme/.test(x.title))).toBe(true);
    expect((await boss.patch(`/api/admin/group/approvals/${ap1}/decision`).set(O).send({ decision: 'rejected', note: 'no' })).status).toBe(200);
    expect((await sales.get(`${url}/${r1.body.id}/download`)).status).toBe(403); expect((await sales.get(url)).body.exports[0].status).toBe('rejected');
    const r2 = await sales.post(url).set(O).send(body); const ap2 = Number((await db.query('SELECT approval_id FROM lm_export_requests WHERE id = $1', [r2.body.id])).rows[0].approval_id);
    await boss.patch(`/api/admin/group/approvals/${ap2}/decision`).set(O).send({ decision: 'approved' });
    await db.query(`UPDATE approval_requests SET decided_at = now() - interval '49 hours' WHERE id = $1`, [ap2]);
    expect((await sales.get(`${url}/${r2.body.id}/download`)).status).toBe(410); expect((await sales.get(url)).body.exports[0].status).toBe('expired');
    const r3 = await sales.post(url).set(O).send(body); const ap3 = Number((await db.query('SELECT approval_id FROM lm_export_requests WHERE id = $1', [r3.body.id])).rows[0].approval_id);
    await boss.patch(`/api/admin/group/approvals/${ap3}/decision`).set(O).send({ decision: 'approved' });
    expect((await sales.get(`${url}/${r3.body.id}/download`)).status).toBe(200); expect((await sales.get(`${url}/${r3.body.id}/download`)).status).toBe(410);
  });
  it('lets a client request their own export, approved by the founder, downloadable once by that client only', async () => {
    const { boss, db, mk, lead } = await world(); const a = await mk('Acme', 'u@acme.test'); const b = await mk('Globex', 'u@globex.test');
    await lead(a.id, { name: 'Acme prospect', at: '2026-11-26T10:00:00Z' }); await lead(b.id, { name: 'Globex prospect', at: '2026-11-26T10:00:00Z' });
    const body = { from: '2026-11-26', to: '2026-11-26' }; const r = await a.a.post('/api/portal/lm/exports').set(O).send(body); expect(r.status).toBe(201); expect(r.body.status).toBe('waiting');
    expect((await a.a.get(`/api/portal/lm/exports/${r.body.id}/download`)).status).toBe(409);
    expect((await a.a.get('/api/portal/lm/exports')).body.exports[0].status).toBe('waiting');
    const ap = Number((await db.query('SELECT approval_id FROM lm_export_requests WHERE id = $1', [r.body.id])).rows[0].approval_id);
    expect((await a.a.patch(`/api/admin/group/approvals/${ap}/decision`).set(O).send({ decision: 'approved' })).status).toBe(403); // a client cannot approve
    expect((await boss.patch(`/api/admin/group/approvals/${ap}/decision`).set(O).send({ decision: 'approved' })).status).toBe(200);
    expect((await b.a.get(`/api/portal/lm/exports/${r.body.id}/download`)).status).toBe(404); // another client cannot fetch it
    const dl = await a.a.get(`/api/portal/lm/exports/${r.body.id}/download`); expect(dl.status).toBe(200); expect(dl.text).toContain('Acme prospect'); expect(dl.text).not.toContain('Globex prospect');
    expect((await a.a.get(`/api/portal/lm/exports/${r.body.id}/download`)).status).toBe(410);
    await boss.patch(`/api/admin/lm/workspaces/${a.id}`).set(O).send({ status: 'suspended' });
    expect((await a.a.post('/api/portal/lm/exports').set(O).send(body)).status).toBe(403);
  });
});
