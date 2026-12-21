import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
// @ts-expect-error plain JavaScript module shared with the website build
import { injectProjectCards, injectServiceCards, renderProjectCard, renderServicePage } from '../../company-website/site-render.mjs';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

const service = { title: 'Mobile Apps', eyebrow: '', heading: 'Apps your customers keep.', lede: '', summary: 'Mobile apps for small businesses.', cards: [{ title: 'Android', text: 'Native apps.' }], faqs: [], ctaTitle: '', ctaText: '', ctaLabel: '', secondaryLabel: '', secondaryHref: '', seoTitle: '', seoDescription: '' };
const project = { name: 'Acme Shop', tag: 'Client Work · Retail', description: 'An online store.', tech: 'Node.js', problem: '', url: 'https://example.com', image: '', featured: false, caseStudy: '## Brief\n\n<script>alert(1)</script>Text.', seoTitle: '', seoDescription: '' };

describe('services and portfolio', () => {
  it('validates, keeps drafts private, freezes what is published and protects live addresses', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] }); await addUser(db, { email: 'n@example.com', roles: [] });
    const as = async (email: string) => { const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD }); return a; };
    const boss = await as('f@example.com'); const nobody = await as('n@example.com');
    const w = (m: 'post' | 'put', url: string, b: object) => boss[m](`/api/admin/site/items${url}`).set('Origin', ORIGIN).send(b);
    const feed = async () => (await request(app).get('/api/public/site-items')).body;
    expect((await w('post', '', { kind: 'service', slug: 'Bad Slug', data: service })).status).toBe(400);
    expect((await w('post', '', { kind: 'project', slug: 'p', data: { ...project, url: 'javascript:alert(1)' } })).status).toBe(400);
    expect((await w('post', '', { kind: 'project', slug: 'p', data: { ...project, image: 'http://insecure.example/x.png' } })).status).toBe(400);
    const sid = (await w('post', '', { kind: 'service', slug: 'mobile-apps', data: service })).body.id;
    const pid = (await w('post', '', { kind: 'project', slug: 'acme-shop', data: project })).body.id;
    expect((await w('post', '', { kind: 'service', slug: 'mobile-apps', data: service })).status).toBe(409);
    expect(await feed()).toEqual({ services: [], projects: [] });
    expect((await w('post', `/${sid}/publish`, {})).body).toMatchObject({ status: 'published', deploy: 'not_configured' }); await w('post', `/${pid}/publish`, {});
    const f = await feed(); expect(f.services[0]).toMatchObject({ slug: 'mobile-apps', title: 'Mobile Apps' }); expect(f.projects[0].caseStudyHtml).toContain('<h2>Brief</h2>'); expect(f.projects[0].caseStudyHtml).not.toContain('<script');
    await w('put', `/${sid}`, { slug: 'mobile-apps', order: 5, data: { ...service, title: 'Changed in draft' } });
    expect((await feed()).services[0].title).toBe('Mobile Apps');
    expect((await w('put', `/${sid}`, { slug: 'new-address', data: service })).status).toBe(409);
    expect((await w('post', `/${sid}/unpublish`, {})).body.status).toBe('draft'); expect((await feed()).services).toEqual([]);
    expect((await nobody.get('/api/admin/site/items')).status).toBe(403);
  });

  it('renders escaped pages and cards, and leaves other pages alone', () => {
    const s = { slug: 'x', ...service, title: 'A <b>', summary: 's' }; const html = renderServicePage('<head></head><main>{{main}}</main>{{seoTitle}}', s, '');
    expect(html).toContain('&lt;b&gt;'); expect(html).not.toContain('<b>');
    const page = '<div class="wrap grid-2">\n    <div class="card">old</div>\n  </div>\n</section>'; expect(injectServiceCards(page, [{ slug: 'x', title: 'New', summary: 's' }]).indexOf('New')).toBeGreaterThan(page.indexOf('old'));
    expect(injectServiceCards(page, [])).toBe(page);
    const card = renderProjectCard({ slug: 'p', name: 'P', tag: 'T', description: 'D', tech: '', problem: '', url: 'javascript:alert(1)', image: 'assets/a.png', caseStudyHtml: '' });
    expect(card).not.toContain('javascript:'); expect(card).toContain('src="assets/a.png"');
    expect(injectProjectCards('<div class="wrap grid-3">', [{ slug: 'a', name: 'A', tag: 't', description: 'd', featured: false }, { slug: 'b', name: 'B', tag: 't', description: 'd', featured: true }]).indexOf('>B<')).toBeLessThan(0 + 400);
  });
});
