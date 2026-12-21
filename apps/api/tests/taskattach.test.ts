import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(200, 7)]);
describe('task attachments', () => {
  it('stores real files on a task, refuses disguised ones, downloads and removes them', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] }); await addUser(db, { email: 'n@example.com', roles: [] });
    const c = (await db.query(`INSERT INTO clients (name) VALUES ('Acme') RETURNING id`)).rows[0].id; const p = (await db.query(`INSERT INTO projects (client_id, name) VALUES ($1,'Site') RETURNING id`, [c])).rows[0].id;
    const t = (await db.query(`INSERT INTO tasks (project_id, title) VALUES ($1,'Write copy') RETURNING id`, [p])).rows[0].id;
    const login = async (e: string) => { const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email: e, password: PASSWORD }); return a; };
    const boss = await login('f@example.com'); const nobody = await login('n@example.com');
    const up = (name: string, body: Buffer) => boss.post(`/api/admin/tasks/${t}/attachments?filename=${encodeURIComponent(name)}`).set('Origin', ORIGIN).set('Content-Type', 'application/octet-stream').send(body);
    expect((await up('brief.pdf', Buffer.from('not a pdf at all'))).status).toBe(400); expect((await up('run.exe', pdf)).status).toBe(400); expect((await up('empty.pdf', Buffer.alloc(0))).status).toBe(400);
    const ok = await up('brief.pdf', pdf); expect(ok.status).toBe(201);
    const list = (await boss.get(`/api/admin/tasks/${t}/attachments`)).body.attachments; expect(list).toHaveLength(1); expect(list[0]).toMatchObject({ filename: 'brief.pdf', size: pdf.length });
    const dl = await boss.get(`/api/admin/tasks/${t}/attachments/${ok.body.id}/download`); expect(dl.status).toBe(200); expect(dl.headers['content-type']).toBe('application/pdf'); expect(dl.headers['x-content-type-options']).toBe('nosniff'); expect(Buffer.from(dl.body).length).toBe(pdf.length);
    expect((await nobody.get(`/api/admin/tasks/${t}/attachments`)).status).toBe(403);
    expect((await boss.get(`/api/admin/tasks/999999/attachments`)).status).toBe(404);
    expect((await boss.delete(`/api/admin/tasks/${t}/attachments/${ok.body.id}`).set('Origin', ORIGIN)).status).toBe(200);
    expect((await boss.get(`/api/admin/tasks/${t}/attachments`)).body.attachments).toEqual([]);
    expect(Number((await db.query('SELECT count(*) AS n FROM document_versions')).rows[0].n)).toBe(0);
  });
});
