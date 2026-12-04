import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN };
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('rest')]);
async function world() {
  const w = await setup(1000, 1000, { globalLimit: 100000 });
  await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] }); await addUser(w.db, { email: 'sales@example.com', roles: ['sales'] });
  await addUser(w.db, { email: 'client@example.com', userType: 'client' }); await addUser(w.db, { email: 'norole@example.com', roles: [] });
  const as = async (e: string) => (await w.login(`${e}@example.com`)).a;
  const boss = await as('boss'); const sales = await as('sales');
  const up = (a: any, q: Record<string, string>, body: Buffer = PDF) => a.post(`/api/admin/documents?${new URLSearchParams(q)}`).set(O).set('Content-Type', 'application/octet-stream').send(body);
  return { ...w, boss, sales, client: await as('client'), norole: await as('norole'), up };
}
const base = { title: 'Service agreement', category: 'contract', filename: 'agreement.pdf' };

describe('documents', () => {
  it('needs sign-in and the right permission; clients are always refused', async () => {
    const { app, boss, sales, client, norole, up } = await world();
    expect((await request(app).get('/api/admin/documents')).status).toBe(401);
    expect((await client.get('/api/admin/documents')).status).toBe(403);
    expect((await norole.get('/api/admin/documents')).status).toBe(403);
    expect((await sales.get('/api/admin/documents')).status).toBe(200);
    expect((await up(sales, base)).status).toBe(403); // reading is allowed, uploading is not
    expect((await up(boss, base)).status).toBe(201);
  });
  it('uploads, lists, downloads the same bytes as an attachment with safe headers, and audits the download', async () => {
    const { boss, sales, db, up } = await world();
    const id = (await up(boss, base)).body.id;
    const list = (await sales.get('/api/admin/documents')).body; expect(list.documents).toHaveLength(1); expect(list.documents[0]).toMatchObject({ title: 'Service agreement', currentVersion: 1, filename: 'agreement.pdf' });
    expect(list.storageUsedBytes).toBeUndefined(); // storage numbers are for managers only
    const d = await sales.get(`/api/admin/documents/${id}/download`).buffer(true).parse((r, cb) => { const c: Buffer[] = []; r.on('data', (x: Buffer) => c.push(x)); r.on('end', () => cb(null, Buffer.concat(c))); });
    expect(d.status).toBe(200); expect(Buffer.compare(d.body, PDF)).toBe(0);
    expect(d.headers['content-type']).toBe('application/pdf'); expect(d.headers['content-disposition']).toMatch(/^attachment;/); expect(d.headers['x-content-type-options']).toBe('nosniff');
    expect((await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'document.downloaded'`)).rows[0].n).toBe(1);
  });
  it('hides restricted documents from people without documents.manage, in lists, details and downloads', async () => {
    const { boss, sales, up } = await world();
    const open = (await up(boss, { ...base, title: 'Handbook', category: 'policy' })).body.id; const secret = (await up(boss, { ...base, title: 'Salary sheet', category: 'hr', access: 'restricted' })).body.id;
    expect((await sales.get('/api/admin/documents')).body.documents.map((x: any) => x.id)).toEqual([open]);
    expect((await boss.get('/api/admin/documents')).body.documents).toHaveLength(2);
    expect((await sales.get(`/api/admin/documents/${secret}`)).status).toBe(404); expect((await sales.get(`/api/admin/documents/${secret}/download`)).status).toBe(404);
    expect((await boss.get(`/api/admin/documents/${secret}/download`)).status).toBe(200);
    expect((await boss.patch(`/api/admin/documents/${secret}`).set(O).send({ access: 'staff' })).status).toBe(200);
    expect((await sales.get(`/api/admin/documents/${secret}`)).status).toBe(200);
  });
  it('rejects disallowed types, fake content, empty files, oversize files and bad details', async () => {
    const { boss, up, db } = await world();
    expect((await up(boss, { ...base, filename: 'run.exe' }, Buffer.from('MZ'))).status).toBe(400);
    expect((await up(boss, { ...base, filename: 'page.html' }, Buffer.from('<script>alert(1)</script>'))).status).toBe(400);
    expect((await up(boss, base, Buffer.from('this is not a pdf'))).status).toBe(400); // extension says pdf, bytes disagree
    expect((await up(boss, { ...base, filename: 'a.png' }, PDF)).status).toBe(400);
    expect((await up(boss, base, Buffer.alloc(0))).status).toBe(400);
    expect((await up(boss, { ...base, category: 'secrets' })).status).toBe(400);
    expect((await up(boss, { ...base, clientId: '999999' })).status).toBe(400);
    const big = Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024 + 1, 1)]); expect((await up(boss, base, big)).status).toBe(413);
    expect((await db.query('SELECT count(*)::int AS n FROM documents')).rows[0].n).toBe(0);
  });
  it('cleans file names so a path cannot be smuggled in', async () => {
    const { boss, up } = await world();
    const id = (await up(boss, { ...base, filename: '../../etc/pass"wd<1>.pdf' })).body.id;
    const f = (await boss.get(`/api/admin/documents/${id}`)).body.versions[0].filename; expect(f).not.toMatch(/[\/\\"<>]/); expect(f.endsWith('.pdf')).toBe(true);
  });
  it('keeps version history, serves any version, and keeps old versions intact', async () => {
    const { boss, up } = await world();
    const id = (await up(boss, { ...base, filename: 'a.pdf' }, PDF)).body.id; const v2 = Buffer.from('%PDF-1.7 second');
    const r = await boss.post(`/api/admin/documents/${id}/versions?filename=a-v2.pdf`).set(O).set('Content-Type', 'application/octet-stream').send(v2); expect(r.status).toBe(201); expect(r.body.version).toBe(2);
    const det = (await boss.get(`/api/admin/documents/${id}`)).body; expect(det.document.currentVersion).toBe(2); expect(det.versions.map((v: any) => v.version)).toEqual([2, 1]);
    const parse = (r: any, cb: any) => { const c: Buffer[] = []; r.on('data', (x: Buffer) => c.push(x)); r.on('end', () => cb(null, Buffer.concat(c))); };
    expect(Buffer.compare((await boss.get(`/api/admin/documents/${id}/download`).buffer(true).parse(parse)).body, v2)).toBe(0);
    expect(Buffer.compare((await boss.get(`/api/admin/documents/${id}/download?version=1`).buffer(true).parse(parse)).body, PDF)).toBe(0);
    expect((await boss.get(`/api/admin/documents/${id}/download?version=9`)).status).toBe(404);
    expect((await boss.post(`/api/admin/documents/99999/versions?filename=x.pdf`).set(O).set('Content-Type', 'application/octet-stream').send(PDF)).status).toBe(404);
  });
  it('archives instead of deleting, can restore, filters by category and search, and refuses a foreign origin', async () => {
    const { boss, up } = await world();
    const a = (await up(boss, { ...base, title: 'Alpha plan', category: 'project' })).body.id; await up(boss, { ...base, title: 'Beta policy', category: 'policy' });
    expect((await boss.get('/api/admin/documents?category=project')).body.documents).toHaveLength(1); expect((await boss.get('/api/admin/documents?q=beta')).body.documents).toHaveLength(1);
    expect((await boss.get('/api/admin/documents?q=%25')).body.documents).toHaveLength(0); // % is searched literally
    expect((await boss.patch(`/api/admin/documents/${a}`).set({ Origin: 'https://evil.example' }).send({ isArchived: true })).status).toBe(403);
    expect((await boss.patch(`/api/admin/documents/${a}`).set(O).send({ isArchived: true })).status).toBe(200);
    expect((await boss.get('/api/admin/documents')).body.documents).toHaveLength(1); expect((await boss.get('/api/admin/documents?archived=true')).body.documents).toHaveLength(1);
    expect((await boss.patch(`/api/admin/documents/${a}`).set(O).send({ isArchived: false })).status).toBe(200);
    expect((await boss.delete(`/api/admin/documents/${a}`).set(O)).status).toBe(404); // there is no delete
  });
});
