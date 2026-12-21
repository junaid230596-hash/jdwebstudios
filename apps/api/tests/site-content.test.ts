import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { DEFAULTS } from '../src/admin/sitecontent.js';
// @ts-expect-error plain JavaScript module shared with the website build
import { applyContent, redirectPages, renderBanner } from '../../company-website/site-render.mjs';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

const page = `<html><body class="x">\n<header class="site"><nav class="navbar" aria-label="Main"><a class="brand">JD Web Studios</a><ul id="navlinks"></ul></nav></header><main>Hi</main><footer class="site"><div class="footer-grid">JD Web Studios</div></footer></body></html>`;

describe('website content', () => {
  it('validates, publishes, versions and restores, and only published content is public', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] }); await addUser(db, { email: 'n@example.com', roles: [] });
    const as = async (email: string) => { const a = request.agent(app); await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email, password: PASSWORD }); return a; };
    const boss = await as('f@example.com'); const nobody = await as('n@example.com');
    const put = (key: string, data: unknown) => boss.put(`/api/admin/site/content/${key}`).set('Origin', ORIGIN).send({ data });
    expect((await put('navigation', { items: [{ label: 'Bad', href: 'javascript:alert(1)', enabled: true, children: [] }] })).status).toBe(400);
    expect((await put('redirects', { rules: [{ from: '/', to: 'about.html' }] })).status).toBe(400);
    expect((await put('redirects', { rules: [{ from: '/a', to: '/b' }, { from: '/b', to: '/c' }] })).status).toBe(400);
    expect((await boss.get('/api/admin/site/content')).body.content.navigation.data.items[0].label).toBe('Home');
    expect((await request(app).get('/api/public/site-content')).body).toEqual({});
    const nav = { items: [{ label: 'Start', href: 'index.html', enabled: true, children: [] }] };
    expect((await put('navigation', nav)).status).toBe(200);
    expect((await request(app).get('/api/public/site-content')).body).toEqual({});
    expect((await boss.post('/api/admin/site/content/navigation/publish').set('Origin', ORIGIN).send({ note: 'First' })).body).toEqual({ version: 1, deploy: 'not_configured' });
    expect((await request(app).get('/api/public/site-content')).body.navigation).toEqual(nav);
    await put('navigation', { items: [{ label: 'Changed', href: 'index.html', enabled: true, children: [] }] });
    await boss.post('/api/admin/site/content/navigation/publish').set('Origin', ORIGIN).send({});
    expect((await boss.post('/api/admin/site/content/navigation/restore/1').set('Origin', ORIGIN)).status).toBe(200);
    expect((await boss.get('/api/admin/site/content')).body.content.navigation.data).toEqual(nav);
    expect((await request(app).get('/api/public/site-content')).body.navigation.items[0].label).toBe('Changed');
    expect((await boss.get('/api/admin/site/log')).body.log.length).toBe(3);
    expect((await nobody.put('/api/admin/site/content/navigation').set('Origin', ORIGIN).send({ data: nav })).status).toBe(403);
  });

  it('renders safely, touches only standard JD pages and never overwrites real pages with redirects', () => {
    const content = { navigation: { items: [{ label: '<script>x</script>', href: 'index.html', enabled: true, children: [] }] }, footer: DEFAULTS.footer, settings: { ...(DEFAULTS.settings as object), announcement: { enabled: true, text: 'Sale & more', link: '' } } };
    const out = applyContent(page, 'index.html', content);
    expect(out).not.toContain('<script>'); expect(out).toContain('&lt;script&gt;'); expect(out).toContain('aria-current="page"'); expect(out).toContain('class="announce"');
    expect(applyContent(page, '404.html', content)).toBe(page);
    const demo = '<body><nav class="navbar"><a class="brand">Bakery</a></nav></body>';
    expect(applyContent(demo, 'bakery.html', content)).toBe(demo);
    expect(renderBanner({ enabled: false, text: 'x', link: '' })).toBe('');
    const stubs = redirectPages([{ from: '/old', to: 'about.html' }, { from: 'about.html', to: 'contact.html' }, { from: '/x', to: 'javascript:alert(1)' }], ['about.html']);
    expect(stubs.map((s: any) => s.file)).toEqual(['old.html', 'old/index.html']);
  });
});

describe('contact and about pages', () => {
  it('validates the models and renders them safely into the real page markup', async () => {
    const { SCHEMAS } = await import('../src/admin/sitecontent.js');
    expect(SCHEMAS.contact_page.safeParse({ ...(DEFAULTS.contact_page as object), mapLink: 'javascript:alert(1)' }).success).toBe(false);
    expect(SCHEMAS.contact_page.safeParse({ ...(DEFAULTS.contact_page as object), phone: '+91 80584 08940', social: [{ label: 'LinkedIn', href: 'https://example.com/jd' }] }).success).toBe(true);
    expect(SCHEMAS.about_page.safeParse({ ...(DEFAULTS.about_page as object), sections: [] }).success).toBe(false);
    const contactHtml = '<main><h1 id="start" style="x">Old</h1><div class="card reveal"><h3>Other ways to reach us</h3><p><strong>Email:</strong> a</p><p><strong>Response time:</strong> b</p>\n    </div></main>';
    const out = applyContent(contactHtml, 'contact.html', { contact_page: { ...(DEFAULTS.contact_page as object), heading: 'New <b>heading</b>', phone: '+91 80584 08940', social: [{ label: 'X', href: 'https://example.com' }] }, settings: DEFAULTS.settings });
    expect(out).toContain('New &lt;b&gt;heading&lt;/b&gt;'); expect(out).toContain('tel:+918058408940'); expect(out).toContain('Follow us'); expect(out).not.toContain('Old');
    expect(applyContent(contactHtml, 'about.html', { contact_page: DEFAULTS.contact_page })).toBe(contactHtml);
  });
});

describe('search settings', () => {
  it('validates per-page settings and lists pages with their sitemap status', async () => {
    const { SCHEMAS } = await import('../src/admin/sitecontent.js');
    const ok = { title: 'New title', description: 'New description.', canonical: '', ogImage: '' };
    expect(SCHEMAS.seo.safeParse({ pages: { 'about.html': ok } }).success).toBe(true);
    expect(SCHEMAS.seo.safeParse({ pages: { 'nope.html': ok } }).success).toBe(false);
    expect(SCHEMAS.seo.safeParse({ pages: { 'about.html': { ...ok, canonical: 'https://evil.example/about.html' } } }).success).toBe(false);
    expect(SCHEMAS.seo.safeParse({ pages: { 'about.html': { ...ok, title: 'x'.repeat(71) } } }).success).toBe(false);
    expect(SCHEMAS.seo.safeParse({ pages: { 'about.html': { ...ok, ogImage: 'javascript:alert(1)' } } }).success).toBe(false);
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 }); await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    const boss = request.agent(app); await boss.post('/api/auth/login').set('Origin', ORIGIN).send({ email: 'f@example.com', password: PASSWORD });
    const pages = (await boss.get('/api/admin/seo/pages')).body.pages; expect(pages.length).toBeGreaterThan(30);
    expect(pages.find((p: any) => p.file === 'index.html')).toMatchObject({ indexing: 'Open to search', inSitemap: true });
    expect(pages.find((p: any) => p.file === 'bakery.html').indexing).toBe('Hidden from search');
    const { applySeo } = await import('../../company-website/site-render.mjs' as string);
    const html = '<title>Old</title><meta name="description" content="old"><meta property="og:title" content="old"><link rel="canonical" href="https://jdwebstudios.com/a.html"><meta name="robots" content="noindex, nofollow">';
    const out = applySeo(html, 'a.html', { pages: { 'a.html': { title: 'A <b>', description: '', canonical: '', ogImage: '' } } });
    expect(out).toContain('<title>A &lt;b&gt;</title>'); expect(out).toContain('content="old"'); expect(out).toContain('noindex, nofollow');
    expect(applySeo(html, 'other.html', { pages: { 'a.html': { title: 'X' } } })).toBe(html);
  });
});

describe('home page editor', () => {
  it('validates the model and edits, hides and reorders the real home page safely', async () => {
    const { SCHEMAS } = await import('../src/admin/sitecontent.js');
    const { readFileSync } = await import('node:fs'); const { applyContent } = await import('../../company-website/site-render.mjs' as string);
    const hp = JSON.parse(JSON.stringify(DEFAULTS.homepage)) as any;
    expect(SCHEMAS.homepage.safeParse(hp).success).toBe(true);
    expect(SCHEMAS.homepage.safeParse({ ...hp, sections: hp.sections.slice(1) }).success).toBe(false);
    expect(SCHEMAS.homepage.safeParse({ ...hp, sections: [hp.sections[0], ...hp.sections.slice(0, 11)] }).success).toBe(false);
    expect(SCHEMAS.homepage.safeParse({ ...hp, hero: { ...hp.hero, primaryHref: 'javascript:alert(1)' } }).success).toBe(false);
    const page = readFileSync(new URL('../../company-website/index.html', import.meta.url), 'utf8');
    hp.hero.heading = 'A <b>new</b> heading'; hp.cta.label = 'Book a call';
    hp.sections = [...hp.sections.filter((s: any) => s.id !== 'pricing' && s.id !== 'cta'), { ...hp.sections.find((s: any) => s.id === 'pricing'), enabled: false }, hp.sections.find((s: any) => s.id === 'cta')];
    const mv = hp.sections.find((s: any) => s.id === 'faq'); hp.sections = [mv, ...hp.sections.filter((s: any) => s !== mv)];
    const out = applyContent(page, 'index.html', { homepage: hp }) as string;
    expect(out).toContain('A &lt;b&gt;new&lt;/b&gt; heading'); expect(out).not.toContain('<b>new</b>'); expect(out).toContain('>Book a call</a>');
    expect(out).not.toContain('Transparent starting prices.'); expect(out.indexOf('Quick answers')).toBeLessThan(out.indexOf('Common problems'));
    expect(out.indexOf('class="hero"')).toBeLessThan(out.indexOf('Quick answers'));
    const odd = page.replace('Common problems', 'Something else'); expect(applyContent(odd, 'index.html', { homepage: DEFAULTS.homepage })).toBe(odd);
  });
});

describe('branding, cookie notice, existing pages and about extras', () => {
  it('validates brand colours and models, and edits the real pages safely', async () => {
    const { SCHEMAS, contrastWithWhite } = await import('../src/admin/sitecontent.js');
    const { readFileSync } = await import('node:fs'); const { applyContent, brandCss } = await import('../../company-website/site-render.mjs' as string);
    const read = (f: string) => readFileSync(new URL(`../../company-website/${f}`, import.meta.url), 'utf8');
    const settings = JSON.parse(JSON.stringify(DEFAULTS.settings)) as any;
    expect(SCHEMAS.settings.safeParse({ ...settings, branding: { ...settings.branding, accent: '#FFFF00' } }).success).toBe(false);
    expect(SCHEMAS.settings.safeParse({ ...settings, branding: { ...settings.branding, accent: 'red' } }).success).toBe(false);
    expect(SCHEMAS.settings.safeParse({ ...settings, branding: { ...settings.branding, accent: '#B2500D' } }).success).toBe(true);
    const { branding: _b, cookie: _c, ...old } = settings; expect(SCHEMAS.settings.safeParse(old).success).toBe(true);
    expect(contrastWithWhite('#B2500D')).toBeGreaterThan(4.5); expect(brandCss({ accent: '#B2500D', primary: '' })).toContain('--accent:#B2500D');
    const branded = { ...settings, branding: { logo: 'media/logo-abc123.png', favicon: 'media/fav-abc123.png', defaultOgImage: 'https://example.com/og.png', accent: '#B2500D', primary: '' }, cookie: { text: 'We use cookies. Read the {privacy}.', privacyHref: 'privacy-policy.html' } };
    const about = applyContent(read('index.html'), 'index.html', { settings: branded, navigation: DEFAULTS.navigation, footer: DEFAULTS.footer }) as string;
    expect(about).toContain('src="media/logo-abc123.png"'); expect(about).toContain('rel="icon" href="media/fav-abc123.png" type="image/png"'); expect(about).toContain('content="https://example.com/og.png"');
    expect(about).toContain('/styles/brand.css'); expect(about).toContain('We use cookies. Read the <a href="privacy-policy.html">Privacy Policy</a>.');
    const demo = applyContent(read('bakery.html'), 'bakery.html', { settings: branded }) as string; expect(demo).not.toContain('/styles/brand.css');
    const sp = JSON.parse(JSON.stringify((await import('../src/admin/existing-pages.js')).SERVICE_PAGES['websites.html']));
    sp.heading = 'A <b>new</b> heading'; sp.cards[0].title = 'Changed card'; sp.ctaLabel = 'Book now';
    const site = applyContent(read('websites.html'), 'websites.html', { service_pages: { pages: { 'websites.html': sp } } }) as string;
    expect(site).toContain('A &lt;b&gt;new&lt;/b&gt; heading'); expect(site).toContain('Changed card'); expect(site).toContain('>Book now</a>');
    const fewer = applyContent(read('websites.html'), 'websites.html', { service_pages: { pages: { 'websites.html': { ...sp, cards: sp.cards.slice(1) } } } }) as string; expect((fewer.match(/class="card reveal"/g) ?? []).length).toBe(sp.cards.length - 1);
    const more = applyContent(read('websites.html'), 'websites.html', { service_pages: { pages: { 'websites.html': { ...sp, cards: [...sp.cards, { title: 'Added card', text: 'Added text.' }] } } } }) as string; expect((more.match(/class="card reveal"/g) ?? []).length).toBe(sp.cards.length + 1); expect(more).toContain('Added card');
    expect(SCHEMAS.service_pages.safeParse({ pages: { 'websites.html': { ...sp, cards: [] } } }).success).toBe(false); expect(SCHEMAS.service_pages.safeParse({ pages: { 'websites.html': { ...sp, cards: [...sp.cards, ...sp.cards] } } }).success).toBe(false);
    const cards = (await import('../src/admin/existing-pages.js')).PORTFOLIO_CARDS; const first = cards[0];
    const pf = applyContent(read('portfolio.html'), 'portfolio.html', { portfolio_cards: { cards: { [first.key]: { name: 'Renamed project', tag: first.tag, description: first.description, tech: first.tech, problem: first.problem, hidden: false }, [cards[1].key]: { name: cards[1].name, tag: cards[1].tag, description: cards[1].description, tech: cards[1].tech, problem: cards[1].problem, hidden: true } } } }) as string;
    expect(pf).toContain('Renamed project'); expect(pf).not.toContain(`<h3>${cards[1].name.replace(/&/g, '&amp;')}</h3>`); expect((pf.match(/class="project-card reveal"/g) ?? []).length).toBe(cards.length - 1);
    const ab = applyContent(read('about.html'), 'about.html', { about_page: { ...(DEFAULTS.about_page as object), team: [{ name: 'Junaid <J>', role: 'Founder', bio: 'Builds things.', photo: '' }], milestones: [{ year: '2025', text: 'Started the studio' }] } }) as string;
    expect(ab).toContain('Our team'); expect(ab).toContain('Junaid &lt;J&gt;'); expect(ab).toContain('Milestones'); expect(ab.indexOf('Our team')).toBeLessThan(ab.indexOf('>Based in<'));
  });
});

describe('fonts and structured data', () => {
  it('validates the settings and keeps the business details in the page data in step', async () => {
    const { SCHEMAS } = await import('../src/admin/sitecontent.js'); const { readFileSync } = await import('node:fs');
    const { applyContent, brandCss } = await import('../../company-website/site-render.mjs' as string);
    const settings = JSON.parse(JSON.stringify(DEFAULTS.settings)) as any;
    expect(SCHEMAS.settings.safeParse({ ...settings, typography: { headingFont: 'comic', bodyFont: 'default' } }).success).toBe(false);
    expect(SCHEMAS.settings.safeParse({ ...settings, structured: { ...settings.structured, sameAs: ['http://insecure.example'] } }).success).toBe(false);
    expect(brandCss({}, { headingFont: 'serif', bodyFont: 'default' })).toContain("--font-display:Georgia");
    const page = readFileSync(new URL('../../company-website/index.html', import.meta.url), 'utf8');
    const ld = (h: string) => JSON.parse(h.match(/<script type="application\/ld\+json">(\{"@context":"https:\/\/schema.org","@graph".*?)<\/script>/s)![1]);
    expect(ld(applyContent(page, 'index.html', { settings }))['@graph'][0]).toEqual(ld(page)['@graph'][0]);
    const out = ld(applyContent(page, 'index.html', { settings: { ...settings, contact: { ...settings.contact, email: 'hello@example.com' }, structured: { telephone: '+91 80584 08940', description: 'New <b>description</b>', sameAs: ['https://www.linkedin.com/company/jd'] } } }))['@graph'][0];
    expect(out).toMatchObject({ email: 'hello@example.com', telephone: '+91 80584 08940', description: 'New <b>description</b>', sameAs: ['https://www.linkedin.com/company/jd'] });
    expect(applyContent(page, 'index.html', { settings: { ...settings, structured: { ...settings.structured, description: '</script><script>alert(1)</script>' } } })).not.toContain('</script><script>alert');
  });
});
