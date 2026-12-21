import { isPreview } from './preview.js';
import { PORTFOLIO_CARDS, SERVICE_PAGES } from './existing-pages.js';
import { SEO_PAGES } from './seo-pages.js';
import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { config } from '../config.js';
import { idSchema } from './common.js';

const text = (n: number) => z.string().trim().max(n);
// A link is a page on this site (about.html, /about), an https address, a mailto: or a tel: link. Never javascript: or data:.
const HREF = /^(?!\/\/)(\/[A-Za-z0-9._~\-/]*(#[\w-]+)?|[a-z0-9][a-z0-9\-/]*\.html(#[\w-]+)?|https:\/\/[^\s"'<>]+|mailto:[^\s"'<>]+|tel:\+?[0-9]+)$/;
const href = z.string().trim().max(300).regex(HREF, 'Use a page on this site, an https link, mailto: or tel:.');
const link = z.object({ label: text(40).min(1), href });
const https = z.string().trim().max(300).regex(/^https:\/\/[^\s"'<>]+$/, 'Use an https link.');
const PAGE = /^\/?[a-z0-9][a-z0-9\-/]*(\.html)?$/;

// Button text is white, so a brand colour must be dark enough to read it (WCAG AA, 4.5 to 1).
const luminance = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrastWithWhite = (hex: string) => 1.05 / (luminance(hex) + 0.05);
const hexColour = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #B2500D.').refine((c) => contrastWithWhite(c) >= 4.5, 'That colour is too light for white text on buttons. Choose a darker one.').or(z.literal(''));
const t400 = z.string().trim().max(400);
export const DEFAULT_ORG_DESCRIPTION = "A digital agency and product studio building websites, custom software, AI solutions and products such as Blinxot.";
export const DEFAULT_COOKIE = 'This site uses basic cookies for essential functionality and, only with your consent, for analytics. See our {privacy} for details.';
const SITE_ORIGIN = (process.env.SITE_URL || 'https://jdwebstudios.com').replace(/\/+$/, '');
const seoImage = z.string().trim().max(300).regex(/^(https:\/\/[^\s"'<>]+|assets\/[A-Za-z0-9._\-/]+|media\/[a-z0-9][a-z0-9-]*\.(png|jpg|gif|webp))$/, 'Use an https link, a file under assets/, or an image from the library.').or(z.literal(''));
const HOME_IDS = ['intro', 'problems', 'services', 'work', 'why', 'process', 'tech', 'promise', 'pricing', 'faq', 'testimonials', 'cta'] as const;
export const SCHEMAS = {
  service_pages: z.object({ pages: z.record(z.string(), z.object({ eyebrow: text(40), heading: text(120).min(1), lede: text(400), cards: z.array(z.object({ title: text(60).min(1), text: text(300).min(1) })).min(1).max(9), ctaHeading: text(160).min(1), ctaText: text(300), ctaLabel: text(30).min(1) })) }).superRefine((v, ctx) => {
    for (const [k, p] of Object.entries(v.pages)) { const base = SERVICE_PAGES[k]; if (!base) ctx.addIssue({ code: 'custom', message: `${k} is not an existing service page.`, path: ['pages', k] }); }
  }),
  portfolio_cards: z.object({ cards: z.record(z.string(), z.object({ name: text(80).min(2), tag: text(80).min(2), description: text(300).min(3), tech: text(200), problem: text(200), hidden: z.boolean() })) }).superRefine((v, ctx) => {
    const keys = new Set(PORTFOLIO_CARDS.map((c) => c.key)); for (const k of Object.keys(v.cards)) if (!keys.has(k)) ctx.addIssue({ code: 'custom', message: `${k} is not an existing portfolio card.`, path: ['cards', k] });
  }),
  homepage: z.object({
    hero: z.object({ eyebrow: text(60), heading: text(160).min(1), lede: text(400), primaryLabel: text(30).min(1), primaryHref: href, secondaryLabel: text(30), secondaryHref: href.or(z.literal('')) }),
    sections: z.array(z.object({ id: z.enum(HOME_IDS), enabled: z.boolean(), eyebrow: text(60), heading: text(160) })).length(HOME_IDS.length),
    cta: z.object({ heading: text(160).min(1), text: text(300), label: text(30).min(1), href }),
  }).superRefine((v, ctx) => { if (new Set(v.sections.map((s) => s.id)).size !== HOME_IDS.length) ctx.addIssue({ code: 'custom', message: 'Each section must appear exactly once.', path: ['sections'] }); }),
  seo: z.object({ pages: z.record(z.string(), z.object({
    title: z.string().trim().max(70), description: z.string().trim().max(170), ogImage: seoImage,
    canonical: z.string().trim().max(300).refine((u) => u === '' || u.startsWith(`${SITE_ORIGIN}/`), `A canonical link must be an address on ${SITE_ORIGIN}.`),
  })) }).superRefine((v, ctx) => {
    const known = new Set(SEO_PAGES.map((p) => p.file));
    for (const k of Object.keys(v.pages)) if (!known.has(k)) ctx.addIssue({ code: 'custom', message: `${k} is not a page on the website.`, path: ['pages', k] });
    if (Object.keys(v.pages).length > 60) ctx.addIssue({ code: 'custom', message: 'Too many pages.', path: ['pages'] });
  }),
  contact_page: z.object({
    heading: text(120).min(1), basedIn: text(120), responseTime: text(100), phone: z.string().trim().regex(/^\+?[0-9 ]{7,20}$/, 'Use digits, spaces and an optional +.').or(z.literal('')),
    hours: text(120), mapLink: https.or(z.literal('')), social: z.array(z.object({ label: text(30).min(1), href: https })).max(6),
  }),
  about_page: z.object({
    heading: text(120).min(1), lede: text(400), locationHeading: text(160),
    team: z.array(z.object({ name: text(60).min(1), role: text(80), bio: text(400), photo: seoImage })).max(12).default([]), milestones: z.array(z.object({ year: text(12).min(1), text: text(200).min(1) })).max(12).default([]),
    sections: z.array(z.object({ title: text(60).min(1), text: text(600).min(1), linkLabel: text(40), linkHref: https.or(z.literal('')) })).min(1).max(8),
  }),
  settings: z.object({
    branding: z.object({ logo: seoImage, favicon: seoImage, defaultOgImage: seoImage, accent: hexColour, primary: hexColour }).default({ logo: '', favicon: '', defaultOgImage: '', accent: '', primary: '' }),
    typography: z.object({ headingFont: z.enum(['default', 'inter', 'serif']), bodyFont: z.enum(['default', 'system', 'serif']) }).default({ headingFont: 'default', bodyFont: 'default' }),
    structured: z.object({ telephone: z.string().trim().regex(/^\+?[0-9 ]{7,20}$/).or(z.literal('')), description: text(300), sameAs: z.array(https).max(8) }).default({ telephone: '', description: DEFAULT_ORG_DESCRIPTION, sameAs: [] }),
    cookie: z.object({ text: t400, privacyHref: href }).default({ text: DEFAULT_COOKIE, privacyHref: 'privacy-policy.html' }),
    contact: z.object({ email: z.string().trim().email().max(120).or(z.literal('')), whatsapp: z.string().trim().regex(/^\d{10,15}$/).or(z.literal('')), address: text(160) }),
    copyright: text(100),
    announcement: z.object({ enabled: z.boolean(), text: text(160), link: href.or(z.literal('')) }),
  }),
  navigation: z.object({ items: z.array(z.object({ label: text(30).min(1), href, enabled: z.boolean(), children: z.array(link).max(8) })).min(1).max(12) }),
  footer: z.object({ description: text(300), columns: z.array(z.object({ title: text(30).min(1), links: z.array(link).max(10) })).max(3), legal: z.array(link).max(5) }),
  redirects: z.object({ rules: z.array(z.object({ from: z.string().trim().max(120).regex(PAGE), to: href })).max(100) }).superRefine((v, ctx) => {
    const froms = v.rules.map((r) => r.from.replace(/^\//, ''));
    v.rules.forEach((r, i) => {
      const f = r.from.replace(/^\//, ''); const t = r.to.replace(/^\//, '');
      if (f === '' || f === 'index.html') ctx.addIssue({ code: 'custom', message: 'The home page cannot be redirected.', path: ['rules', i] });
      if (f === t || froms.includes(t)) ctx.addIssue({ code: 'custom', message: 'A redirect cannot point at itself or at another redirect.', path: ['rules', i] });
      if (froms.indexOf(f) !== i) ctx.addIssue({ code: 'custom', message: 'The same address is redirected twice.', path: ['rules', i] });
    });
  }),
} as const;
export type SiteKey = keyof typeof SCHEMAS;
const KEYS = Object.keys(SCHEMAS) as SiteKey[];

/** Today's site, so editing starts from what visitors see now. */
export const DEFAULTS: Record<SiteKey, unknown> = {
  settings: { typography: { headingFont: 'default', bodyFont: 'default' }, structured: { telephone: '', description: DEFAULT_ORG_DESCRIPTION, sameAs: [] }, branding: { logo: '', favicon: '', defaultOgImage: '', accent: '', primary: '' }, cookie: { text: DEFAULT_COOKIE, privacyHref: 'privacy-policy.html' }, contact: { email: 'jdwebstudios@gmail.com', whatsapp: '918058408940', address: 'Udaipur, Rajasthan, India' }, copyright: 'JD Web Studios. All rights reserved.', announcement: { enabled: false, text: '', link: '' } },
  navigation: { items: [
    { label: 'Home', href: 'index.html', enabled: true, children: [] },
    { label: 'Services', href: 'services.html', enabled: true, children: [{ label: 'All Services', href: 'services.html' }, { label: 'Website Development', href: 'websites.html' }, { label: 'Web Applications', href: 'web-applications.html' }, { label: 'SaaS Development', href: 'saas-development.html' }, { label: 'SEO & Optimization', href: 'seo-optimization.html' }] },
    ...[['Portfolio', 'portfolio'], ['Industries', 'industries'], ['Products', 'products'], ['About', 'about'], ['Founder', 'founder'], ['Pricing', 'pricing'], ['Process', 'process'], ['Blog', 'blog'], ['FAQ', 'faq']].map(([label, p]) => ({ label, href: `${p}.html`, enabled: true, children: [] })),
  ] },
  footer: { description: 'Websites, web applications and SaaS platforms for businesses that want to grow — designed and built from Udaipur, Rajasthan.', columns: [
    { title: 'Navigate', links: [['Home', 'index'], ['Services', 'services'], ['Portfolio', 'portfolio'], ['Products', 'products'], ['About', 'about'], ['Founder', 'founder'], ['Pricing', 'pricing'], ['Blog', 'blog'], ['Contact', 'contact']].map(([label, p]) => ({ label, href: `${p}.html` })) },
    { title: 'Services', links: [['Website Development', 'websites'], ['Web Applications', 'web-applications'], ['SaaS Development', 'saas-development'], ['SEO & Optimization', 'seo-optimization']].map(([label, p]) => ({ label, href: `${p}.html` })) },
  ], legal: [{ label: 'Privacy Policy', href: 'privacy-policy.html' }, { label: 'Terms & Conditions', href: 'terms-conditions.html' }] },
  redirects: { rules: [] },
  seo: { pages: {} },
  service_pages: { pages: {} },
  portfolio_cards: { cards: {} },
  homepage: {"hero": {"eyebrow": "Digital Agency & Product Studio", "heading": "Build a Digital Presence That Grows Your Business.", "lede": "We build websites, custom web applications, AI-enabled workflows and software products designed around real business goals — not one-size-fits-all templates.", "primaryLabel": "Start Your Project", "primaryHref": "contact.html", "secondaryLabel": "View Our Work", "secondaryHref": "portfolio.html"}, "sections": [{"id": "intro", "enabled": true, "eyebrow": "", "heading": ""}, {"id": "problems", "enabled": true, "eyebrow": "Common problems", "heading": "If any of this sounds familiar, that's exactly what we fix."}, {"id": "services", "enabled": true, "eyebrow": "What we do", "heading": "Four ways to build your digital infrastructure."}, {"id": "work", "enabled": true, "eyebrow": "Recent work", "heading": "A sample of what's been built so far."}, {"id": "why", "enabled": true, "eyebrow": "Why JD Web Studios", "heading": "What makes this different from hiring \"someone who makes websites.\""}, {"id": "process", "enabled": true, "eyebrow": "How it works", "heading": "Six stages, one point of contact."}, {"id": "tech", "enabled": true, "eyebrow": "Technology", "heading": "Built on a real, working stack."}, {"id": "promise", "enabled": true, "eyebrow": "The JD Web Studios promise", "heading": "The kind of guarantees you'd expect from a big agency — from a studio that actually answers."}, {"id": "pricing", "enabled": true, "eyebrow": "Pricing", "heading": "Transparent starting prices."}, {"id": "faq", "enabled": true, "eyebrow": "Questions", "heading": "Quick answers"}, {"id": "testimonials", "enabled": true, "eyebrow": "", "heading": "What our clients say"}, {"id": "cta", "enabled": true, "eyebrow": "", "heading": ""}], "cta": {"heading": "Ready to build something that actually works for your business?", "text": "Tell us what you're trying to build. We'll reply within 48 hours with a clear next step — no obligation.", "label": "Start Your Project", "href": "contact.html"}},
  contact_page: { heading: "Tell us about the project — we'll reply within 48 hours.", basedIn: 'Udaipur, Rajasthan — serving clients across India', responseTime: 'Within 48 hours, usually sooner', phone: '', hours: '', mapLink: '', social: [] },
  about_page: { heading: 'A technology studio, not just someone who makes websites.', lede: 'JD Web Studios designs and builds websites, web applications and SaaS products for Indian businesses — with one person handling the work end to end.', locationHeading: 'Udaipur, Rajasthan — working with businesses across India.', team: [], milestones: [], sections: [
    { title: 'What we do', text: 'JD Web Studios builds digital infrastructure for small and growing businesses — websites that represent them properly, and software that fits how they actually operate.', linkLabel: '', linkHref: '' },
    { title: 'Why it exists', text: "Most small businesses are stuck choosing between a cheap, generic template and a large agency that's slow and expensive. JD Web Studios exists in between — practical, direct, and technically solid.", linkLabel: '', linkHref: '' },
    { title: 'Who it helps', text: 'Small businesses, startups, local businesses and professionals across India who need a real online presence or custom software, not just a brochure page.', linkLabel: '', linkHref: '' },
    { title: 'Development philosophy', text: "Practical over trendy. Every build favors technology that's maintainable and proven — Node.js, PostgreSQL, and clean, semantic front-end code — over whatever framework is fashionable that month.", linkLabel: '', linkHref: '' },
    { title: 'Focus on practical technology', text: 'The goal is always a working, revenue-generating outcome — a site that loads fast and converts, a system that saves real hours, not a portfolio piece.', linkLabel: '', linkHref: '' },
    { title: 'Long-term vision', text: 'JD Web Studios combines client-focused digital services with the development of its own software products, including Blinxot. The agency and product work share engineering standards while serving distinct audiences.', linkLabel: 'Explore Blinxot', linkHref: 'https://blinxot.jdwebstudios.com/' },
  ] },
};

export function siteContentRouter(db: Db) {
  const r = Router(); const manage = requirePermission('content.manage');
  const key = (v: unknown) => KEYS.find((k) => k === v);
  const uid = (req: any) => req.auth!.user.id as string;

  async function deploy(): Promise<string> {
    const url = config.SITE_DEPLOY_HOOK_URL; if (!url) return 'not_configured';
    try { const x = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(10_000) }); return x.ok ? 'sent' : 'failed'; } catch { return 'failed'; }
  }
  const log = (req: any, action: string, k: string, version: number | null, status: string) =>
    db.query('INSERT INTO site_publish_log (user_id, action, content_key, version, deploy_status) VALUES ($1,$2,$3,$4,$5)', [uid(req), action, k, version, status]);

  r.get('/site/content', manage, wrap(async (_req, res) => {
    const rows = (await db.query('SELECT key, draft, published, published_version, published_at FROM site_content')).rows;
    res.json({ content: Object.fromEntries(rows.map((x) => [x.key, { data: x.draft ?? x.published ?? DEFAULTS[x.key as SiteKey], hasDraft: x.draft != null, published: x.published != null, version: x.published_version, publishedAt: x.published_at }])), deployConfigured: !!config.SITE_DEPLOY_HOOK_URL });
  }));

  r.put('/site/content/:key', manage, wrap(async (req, res) => {
    const k = key(req.params.key); if (!k) return void res.status(404).json({ error: 'Unknown content.' });
    const p = SCHEMAS[k].safeParse(req.body?.data);
    if (!p.success) return void res.status(400).json({ error: p.error.issues[0] ? `${p.error.issues[0].path.join(' › ')}: ${p.error.issues[0].message}`.replace(/^: /, '') : 'Invalid content.' });
    await db.query('UPDATE site_content SET draft = $2::jsonb, updated_by = $3, updated_at = now() WHERE key = $1', [k, JSON.stringify(p.data), uid(req)]);
    await audit(db, { userId: uid(req), action: 'site.draft_saved', entity: 'site_content', entityId: k, ip: req.ip }); res.json({ ok: true });
  }));

  r.post('/site/content/:key/discard', manage, wrap(async (req, res) => {
    const k = key(req.params.key); if (!k) return void res.status(404).json({ error: 'Unknown content.' });
    await db.query('UPDATE site_content SET draft = NULL, updated_at = now() WHERE key = $1', [k]); res.json({ ok: true });
  }));

  r.post('/site/content/:key/publish', manage, wrap(async (req, res) => {
    const k = key(req.params.key); if (!k) return void res.status(404).json({ error: 'Unknown content.' });
    const note = z.string().trim().max(200).safeParse(req.body?.note ?? '');
    const out = await db.transaction(async (tx) => {
      const c = (await tx.query('SELECT draft, published_version FROM site_content WHERE key = $1 FOR UPDATE', [k])).rows[0];
      if (!c?.draft) return null;
      const version = Number(c.published_version) + 1;
      await tx.query('INSERT INTO site_content_versions (key, version, data, note, created_by) VALUES ($1,$2,$3::jsonb,$4,$5)', [k, version, JSON.stringify(c.draft), note.success && note.data ? note.data : null, uid(req)]);
      await tx.query('UPDATE site_content SET published = draft, draft = NULL, published_version = $2, published_at = now() WHERE key = $1', [k, version]);
      return version;
    });
    if (out == null) return void res.status(409).json({ error: 'There are no unpublished changes.' });
    const status = await deploy(); await log(req, 'publish', k, out, status);
    await audit(db, { userId: uid(req), action: 'site.published', entity: 'site_content', entityId: k, ip: req.ip, meta: { version: out } });
    res.json({ version: out, deploy: status });
  }));

  r.get('/site/content/:key/versions', manage, wrap(async (req, res) => {
    const k = key(req.params.key); if (!k) return void res.status(404).json({ error: 'Unknown content.' });
    res.json({ versions: (await db.query('SELECT v.version, v.note, v.created_at, u.full_name FROM site_content_versions v LEFT JOIN users u ON u.id = v.created_by WHERE v.key = $1 ORDER BY v.version DESC LIMIT 30', [k])).rows.map((v) => ({ version: v.version, note: v.note, at: v.created_at, by: v.full_name })) });
  }));
  // Restoring only fills the draft. Nothing changes on the site until it is published again.
  r.post('/site/content/:key/restore/:version', manage, wrap(async (req, res) => {
    const k = key(req.params.key); const v = idSchema.safeParse(req.params.version); if (!k || !v.success) return void res.status(404).json({ error: 'Version not found.' });
    const x = (await db.query('SELECT data FROM site_content_versions WHERE key = $1 AND version = $2', [k, v.data])).rows[0];
    if (!x) return void res.status(404).json({ error: 'Version not found.' });
    await db.query('UPDATE site_content SET draft = $2::jsonb, updated_by = $3, updated_at = now() WHERE key = $1', [k, JSON.stringify(x.data), uid(req)]);
    await log(req, 'restore_to_draft', k, v.data, 'none'); res.json({ ok: true });
  }));
  r.get('/site/existing', manage, wrap(async (_req, res) => { res.json({ servicePages: SERVICE_PAGES, portfolioCards: PORTFOLIO_CARDS }); }));
  r.get('/site/log', manage, wrap(async (_req, res) => {
    res.json({ log: (await db.query('SELECT l.action, l.content_key, l.version, l.deploy_status, l.created_at, u.full_name FROM site_publish_log l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 30')).rows.map((l) => ({ action: l.action, key: l.content_key, version: l.version, deploy: l.deploy_status, at: l.created_at, by: l.full_name })) });
  }));
  return r;
}

/** What the website build reads. Published content only. */
export function publicSiteContentRouter(db: Db) {
  const r = Router();
  r.get('/site-content', wrap(async (req, res) => {
    // With the secret preview token, unpublished drafts are included. Never cached.
    const preview = isPreview(req); res.setHeader('Cache-Control', preview ? 'no-store' : 'public, max-age=30');
    const rows = (await db.query('SELECT key, draft, published FROM site_content')).rows.map((x) => [x.key, preview ? (x.draft ?? x.published) : x.published]).filter(([, v]) => v != null);
    res.json(Object.fromEntries(rows));
  }));
  return r;
}
