import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('people file', () => {
  it('saves one review per month, links only HR documents, and refuses other staff', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    const f = await addUser(db, { email: 'f@example.com', roles: ['founder'] }); await addUser(db, { email: 'n@example.com', roles: [] });
    const uidF = (f as any).id ?? (f as any);
    const p = (await db.query(`INSERT INTO workforce_profiles (user_id, worker_type, display_name, status) VALUES ($1,'human','Asha','active') RETURNING id`, [uidF])).rows[0].id;
    const hr = (await db.query(`INSERT INTO documents (title, category) VALUES ('Offer letter','hr') RETURNING id`)).rows[0].id;
    const other = (await db.query(`INSERT INTO documents (title, category) VALUES ('Brand kit','company') RETURNING id`)).rows[0].id;
    const as = async (email: string) => { const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD }); return a; };
    const boss = await as('f@example.com'); const nobody = await as('n@example.com');
    const put = (b: object) => boss.put(`/api/admin/people/${p}/review`).set('Origin', ORIGIN).send(b);
    expect((await put({ month: '2026-12', rating: 4, notes: 'Steady' })).status).toBe(200);
    expect((await put({ month: '2026-12', rating: 5, notes: 'Great' })).status).toBe(200);
    expect((await put({ month: '2026-12', rating: 9 })).status).toBe(400);
    const link = (id: number) => boss.post(`/api/admin/people/${p}/documents`).set('Origin', ORIGIN).send({ documentId: id });
    expect((await link(hr)).status).toBe(200); expect((await link(other)).status).toBe(404);
    const file = (await boss.get(`/api/admin/people/${p}/file?month=2026-12`)).body;
    expect(file.review).toEqual({ rating: 5, notes: 'Great' }); expect(file.docs).toEqual([{ id: Number(hr), title: 'Offer letter' }]);
    expect((await nobody.get(`/api/admin/people/${p}/file`)).status).toBe(403);
    expect((await db.query(`SELECT access FROM documents WHERE id = $1`, [hr])).rows[0].access).toBe('restricted');
  });
});
