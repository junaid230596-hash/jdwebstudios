import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
vi.hoisted(() => { process.env.MEDIA_LIBRARY_ENABLED = '1'; });
import { createApp } from '../src/app.js';
// @ts-expect-error plain JavaScript module shared with the website build
import { mediaNames } from '../../company-website/site-render.mjs';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

const png = (n = 40) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(n, 1)]);
const jpg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 2)]);

describe('image library (turned on)', () => {
  it('accepts real images only, serves them, protects images in use and replaces safely', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] }); await addUser(db, { email: 'n@example.com', roles: [] });
    const as = async (email: string) => { const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD }); return a; };
    const boss = await as('f@example.com'); const nobody = await as('n@example.com');
    const up = (b: Buffer, qs = 'name=Shop%20front') => boss.post(`/api/admin/media/upload?${qs}`).set('Origin', ORIGIN).set('Content-Type', 'application/octet-stream').send(b);
    expect((await boss.get('/api/admin/media/status')).body.enabled).toBe(true);
    expect((await up(Buffer.from('<svg onload=alert(1)></svg>'))).status).toBe(400);
    expect((await up(Buffer.from('not an image at all, just text'))).status).toBe(400);
    expect((await up(Buffer.concat([png(), Buffer.alloc(1_000_001)]))).status).toBe(413);
    const ok = await up(png(), 'name=Shop%20front&alt=The%20shop&folder=clients'); expect(ok.status).toBe(201); const path: string = ok.body.path; const filename = path.replace('media/', '');
    expect(filename).toMatch(/^shop-front-[0-9a-f]{6}\.png$/);
    const file = await request(app).get(`/api/public/media/${filename}`); expect(file.status).toBe(200); expect(file.headers['content-type']).toBe('image/png'); expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect((await request(app).get('/api/public/media/..%2Fetc%2Fpasswd')).status).toBe(404);
    expect((await boss.get('/api/admin/media?q=shop')).body.files[0]).toMatchObject({ filename, alt: 'The shop', folder: 'clients', usedIn: [] });
    const id = (await boss.get('/api/admin/media')).body.files[0].id;
    expect((await boss.get(`/api/admin/media/${id}/preview`)).body.dataUrl).toMatch(/^data:image\/png;base64,/);
    const post = await boss.post('/api/admin/blog').set('Origin', ORIGIN).send({ title: 'Uses image', slug: 'uses-image', excerpt: 'x', body: 'y', featuredImage: path });
    expect(post.status).toBe(201);
    const del = await boss.delete(`/api/admin/media/${id}`).set('Origin', ORIGIN); expect(del.status).toBe(409); expect(del.body.error).toContain('Blog: Uses image');
    expect((await boss.put(`/api/admin/blog/${post.body.id}`).set('Origin', ORIGIN).send({ title: 'Uses image', slug: 'uses-image', excerpt: 'x', body: 'y', featuredImage: 'media/other.png' })).status).toBe(200);
    expect((await boss.post(`/api/admin/media/${id}/replace`).set('Origin', ORIGIN).set('Content-Type', 'application/octet-stream').send(jpg())).status).toBe(400);
    expect((await boss.post(`/api/admin/media/${id}/replace`).set('Origin', ORIGIN).set('Content-Type', 'application/octet-stream').send(png(80))).status).toBe(200);
    expect((await boss.delete(`/api/admin/media/${id}`).set('Origin', ORIGIN)).status).toBe(200);
    expect((await nobody.get('/api/admin/media')).status).toBe(403);
    expect(mediaNames({ a: `x media/shop-front-abc123.png y media/a-b.jpg, media/bad name.png media/UP.png` }).sort()).toEqual(['a-b.jpg', 'shop-front-abc123.png']);
  });
});
