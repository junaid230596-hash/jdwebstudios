import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
vi.hoisted(() => { process.env.SITE_PREVIEW_TOKEN = 'preview-token-0123456789abcdef-xyz'; process.env.SITE_PREVIEW_DEPLOY_HOOK_URL = 'https://api.vercel.com/v1/integrations/deploy/prj_x/hook'; process.env.SITE_PREVIEW_URL = 'https://preview.example.com'; });
import { createApp } from '../src/app.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('preview site', () => {
  it('shows drafts only to a request carrying the secret token', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 }); await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    const boss = request.agent(app); await boss.post('/api/auth/login').set('Origin', ORIGIN).send({ email: 'f@example.com', password: PASSWORD });
    const T = 'preview-token-0123456789abcdef-xyz'; const w = (m: 'post' | 'put', u: string, b: object) => boss[m](`/api/admin${u}`).set('Origin', ORIGIN).send(b);
    await w('put', '/site/content/navigation', { data: { items: [{ label: 'Draft only', href: 'index.html', enabled: true, children: [] }] } });
    await w('post', '/blog', { title: 'Draft post', slug: 'draft-post', excerpt: 'x', body: 'Body text' });
    await w('post', '/site/items', { kind: 'service', slug: 'draft-service', data: { title: 'Draft Service', eyebrow: '', heading: 'Heading here', lede: '', summary: 'A summary.', cards: [{ title: 'a', text: 'b' }], faqs: [], ctaTitle: '', ctaText: '', ctaLabel: '', secondaryLabel: '', secondaryHref: '', seoTitle: '', seoDescription: '' } });
    const get = (p: string, t?: string) => request(app).get(`/api/public/${p}${t ? `?preview=${t}` : ''}`);
    expect((await get('site-content')).body).toEqual({}); expect((await get('blog')).body.posts).toEqual([]); expect((await get('site-items')).body.services).toEqual([]);
    for (const bad of ['wrong', 'preview-token-0123456789abcdef-xy', T + 'x']) expect((await get('blog', bad)).body.posts).toEqual([]);
    const c = await get('site-content', T); expect(c.body.navigation.items[0].label).toBe('Draft only'); expect(c.headers['cache-control']).toBe('no-store');
    expect((await get('blog', T)).body.posts[0]).toMatchObject({ slug: 'draft-post' }); expect((await get('site-items', T)).body.services[0]).toMatchObject({ slug: 'draft-service' });
    expect((await boss.get('/api/admin/site/preview')).body).toEqual({ configured: true, url: 'https://preview.example.com' });
    const fake = vi.fn().mockResolvedValue({ ok: true }); vi.stubGlobal('fetch', fake);
    expect((await boss.post('/api/admin/site/preview/rebuild').set('Origin', ORIGIN)).status).toBe(200); vi.unstubAllGlobals();
    expect(fake.mock.calls[0][0]).toBe('https://api.vercel.com/v1/integrations/deploy/prj_x/hook');
  });
});
