import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('image library (default: off)', () => {
  it('is switched off unless enabled, and image links keep working', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 }); await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    const boss = request.agent(app); await boss.post('/api/auth/login').set('Origin', ORIGIN).send({ email: 'f@example.com', password: PASSWORD });
    expect((await boss.get('/api/admin/media/status')).body.enabled).toBe(false);
    expect((await boss.get('/api/admin/media')).status).toBe(404);
    expect((await boss.post('/api/admin/media/upload?name=x').set('Origin', ORIGIN).set('Content-Type', 'application/octet-stream').send(Buffer.from([1, 2, 3]))).status).toBe(404);
    expect((await boss.post('/api/admin/blog').set('Origin', ORIGIN).send({ title: 'Linked image', slug: 'linked-image', excerpt: 'x', body: 'y', featuredImage: 'https://example.com/a.png' })).status).toBe(201);
  });
});
