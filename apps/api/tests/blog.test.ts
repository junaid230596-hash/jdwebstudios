import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { renderMarkdown } from '../src/admin/blogmd.js';
import { promoteDue } from '../src/admin/blog.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('blog', () => {
  it('turns Markdown into safe HTML', () => {
    const h = renderMarkdown('# Big\n\n<script>alert(1)</script>\n\n[bad](javascript:alert(1)) and [good](https://example.com)\n\n![x](javascript:alert(1)) ![ok](assets/a.png)\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n<img src=x onerror=alert(1)>');
    expect(h).not.toMatch(/<script|javascript:|onerror|<h1/i); expect(h).toContain('<h2>Big</h2>'); expect(h).toContain('href="https://example.com"'); expect(h).toContain('src="assets/a.png"'); expect(h).toContain('<table>');
  });

  it('keeps edits private until published, protects live addresses, schedules and unpublishes', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] }); await addUser(db, { email: 'n@example.com', roles: [] });
    const as = async (email: string) => { const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD }); return a; };
    const boss = await as('f@example.com'); const nobody = await as('n@example.com');
    const w = (m: 'post' | 'put', url: string, b: object = {}) => boss[m](`/api/admin${url}`).set('Origin', ORIGIN).send(b);
    const pub = async () => (await request(app).get('/api/public/blog')).body.posts;
    const base = { title: 'GST basics', slug: 'gst-basics', excerpt: 'Short summary.', body: '## Hello\n\nWorld.' };
    expect((await w('post', '/blog', { ...base, slug: 'Bad Slug' })).status).toBe(400);
    expect((await w('post', '/blog', { ...base, featuredImage: 'javascript:alert(1)' })).status).toBe(400);
    const id = (await w('post', '/blog', base)).body.id;
    expect((await w('post', '/blog', base)).status).toBe(409);
    expect(await pub()).toEqual([]);
    expect((await w('post', `/blog/${id}/publish`)).body).toMatchObject({ status: 'published', deploy: 'not_configured' });
    expect((await pub())[0]).toMatchObject({ slug: 'gst-basics', title: 'GST basics', minutes: 1 }); expect((await pub())[0].html).toContain('<h2>Hello</h2>');
    await w('put', `/blog/${id}`, { ...base, title: 'GST basics, edited', body: 'Changed' });
    expect((await pub())[0].title).toBe('GST basics');
    expect((await w('put', `/blog/${id}`, { ...base, slug: 'new-address' })).status).toBe(409);
    await w('post', `/blog/${id}/publish`); expect((await pub())[0].title).toBe('GST basics, edited');
    const later = new Date(Date.now() + 3600_000).toISOString();
    const id2 = (await w('post', '/blog', { ...base, title: 'Scheduled post', slug: 'scheduled-post' })).body.id;
    expect((await w('post', `/blog/${id2}/publish`, { publishAt: new Date(Date.now() - 1000).toISOString() })).status).toBe(400);
    expect((await w('post', `/blog/${id2}/publish`, { publishAt: later })).body.status).toBe('scheduled');
    expect((await pub()).map((p: any) => p.slug)).toEqual(['gst-basics']);
    await db.query(`UPDATE blog_posts SET publish_at = now() - interval '1 minute' WHERE id = $1`, [id2]);
    expect(await promoteDue(db)).toBe(1); expect((await pub()).map((p: any) => p.slug).sort()).toEqual(['gst-basics', 'scheduled-post']);
    expect((await w('post', `/blog/${id}/unpublish`)).body.status).toBe('draft');
    expect((await pub()).map((p: any) => p.slug)).toEqual(['scheduled-post']);
    expect((await nobody.get('/api/admin/blog')).status).toBe(403);
    expect((await boss.get('/api/admin/blog?q=sched')).body.posts).toHaveLength(1);
  });
});

describe('blog writing assistant', () => {
  it('needs a configured provider, returns text only, and makes a person confirm before an AI-assisted post goes live', async () => {
    const { vi } = await import('vitest'); const { encrypt, encryptionKey } = await import('../src/lm/crypto.js');
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 }); await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    const boss = request.agent(app); await boss.post('/api/auth/login').set('Origin', ORIGIN).send({ email: 'f@example.com', password: PASSWORD });
    const ask = (task = 'ideas') => boss.post('/api/admin/blog/ai').set('Origin', ORIGIN).send({ task, text: 'GST for small shops' });
    expect((await ask()).status).toBe(409);
    process.env.LM_ENCRYPTION_KEY = 'ab'.repeat(32);
    const key = encryptionKey(); if (!key) return;
    await db.query(`UPDATE ai_provider_settings SET enabled = true, default_model = 'test-model', api_key_enc = $1, key_last4 = 'abcd' WHERE provider = 'anthropic'`, [encrypt('sk-test-key-1234567890abcd', key)]);
    const fake = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ content: [{ type: 'text', text: '1. Idea one' }] }) }); vi.stubGlobal('fetch', fake);
    const r = await ask(); vi.unstubAllGlobals();
    expect(r.body).toEqual({ text: '1. Idea one' });
    expect(fake.mock.calls[0][0]).toBe('https://api.anthropic.com/v1/messages'); expect(fake.mock.calls[0][1].headers['x-api-key']).toBe('sk-test-key-1234567890abcd');
    expect(Number((await db.query('SELECT count(*) AS n FROM blog_posts')).rows[0].n)).toBe(0);
    const id = (await boss.post('/api/admin/blog').set('Origin', ORIGIN).send({ title: 'AI post', slug: 'ai-post', excerpt: 'Short.', body: 'Text', aiAssisted: true })).body.id;
    const pub = (b: object) => boss.post(`/api/admin/blog/${id}/publish`).set('Origin', ORIGIN).send(b);
    expect((await pub({})).status).toBe(409);
    expect((await pub({ confirmAi: true })).body.status).toBe('published');
  });
});
