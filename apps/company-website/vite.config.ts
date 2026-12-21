import { defineConfig, type Plugin } from 'vite';
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { applyContent, redirectPages, renderPostPage, injectBlogCards, addToSitemap, blogFile, renderServicePage, renderCaseStudyPage, injectServiceCards, injectProjectCards, addPagesToSitemap, serviceFile, caseFile, pageUrl, mediaNames, brandCss } from './site-render.mjs';

// Every .html file in this folder is a page of the public website (multi-page build, no framework).
const pages = Object.fromEntries(
  readdirSync(__dirname).filter((f) => f.endsWith('.html')).map((f) => [f.replace(/\.html$/, ''), resolve(__dirname, f)]),
);

// Tells the contact form where the API lives (set VITE_API_URL at build time, e.g. https://api.jdwebstudios.com).
function apiBaseMeta(apiUrl: string): Plugin {
  return {
    name: 'api-base-meta',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'api-base', content: apiUrl }, injectTo: 'head' }],
  };
}

// On the preview site every page is marked noindex, so it can never appear in search results.
const noindexIfPreview = (x: string) => (process.env.SITE_PREVIEW_TOKEN ? (/<meta name="robots"/.test(x) ? x.replace(/<meta name="robots"[^>]*>/, '<meta name="robots" content="noindex, nofollow">') : x.replace('</head>', '<meta name="robots" content="noindex, nofollow">\n</head>')) : x);
// Reads what was published in JD Central. If the API is set but unreachable the build stops, so the live site keeps its last good version.
async function loadContent(apiUrl: string): Promise<Record<string, any>> {
  if (!apiUrl) return {};
  try {
    const preview = process.env.SITE_PREVIEW_TOKEN ? `${'?preview=' + encodeURIComponent(process.env.SITE_PREVIEW_TOKEN)}` : '';
    const get = async (p: string) => { const r = await fetch(`${apiUrl}${p}${p.includes('testimonials') ? '' : preview}`, { signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return (await r.json()) as any; };
    const items = await get('/api/public/site-items');
    return { ...(await get('/api/public/site-content')), blog: (await get('/api/public/blog')).posts ?? [], services: items.services ?? [], projects: items.projects ?? [], testimonials: (await get('/api/public/testimonials')).testimonials ?? [] };
  } catch (e) {
    if (process.env.SITE_CONTENT_OPTIONAL === '1') { console.warn(`Site content not loaded (${(e as Error).message}); using the page files as they are.`); return {}; }
    throw new Error(`Could not load website content from JD Central (${(e as Error).message}). Set SITE_CONTENT_OPTIONAL=1 to build without it.`);
  }
}
function siteContent(content: Record<string, any>, apiUrl: string): Plugin {
  const files = Object.keys(pages).map((p) => `${p}.html`);
  // A CMS post never replaces one of the existing hand-written pages.
  const posts: any[] = (content.blog ?? []).filter((p: any) => !files.includes(blogFile(p.slug)));
  const template = posts.length ? readFileSync(resolve(__dirname, 'templates/blog-post.html'), 'utf8') : '';
  const services: any[] = (content.services ?? []).filter((x: any) => !files.includes(serviceFile(x.slug)));
  const projects: any[] = (content.projects ?? []).filter((x: any) => !(x.caseStudyHtml && files.includes(caseFile(x.slug))));
  const cases = projects.filter((x) => x.caseStudyHtml);
  const tpl = (n: string) => readFileSync(resolve(__dirname, `templates/${n}.html`), 'utf8');
  return {
    name: 'site-content',
    transformIndexHtml: { order: 'pre', handler: (html, ctx) => { const f = basename(ctx.filename ?? ''); const h = f === 'blog.html' ? injectBlogCards(html, posts) : f === 'services.html' ? injectServiceCards(html, services) : f === 'portfolio.html' ? injectProjectCards(html, projects) : html; return noindexIfPreview(applyContent(h, f, content)); } },
    generateBundle() {
      const css = brandCss(content.settings?.branding, content.settings?.typography); if (css) this.emitFile({ type: 'asset', fileName: 'styles/brand.css', source: css });
      for (const p of redirectPages(content.redirects?.rules, files)) this.emitFile({ type: 'asset', fileName: p.file, source: p.html });
      if (services.length) { const t = tpl('service-page'); for (const x of services) this.emitFile({ type: 'asset', fileName: serviceFile(x.slug), source: noindexIfPreview(applyContent(renderServicePage(t, x, apiUrl), serviceFile(x.slug), content)) }); }
      if (cases.length) { const t = tpl('case-study'); for (const x of cases) this.emitFile({ type: 'asset', fileName: caseFile(x.slug), source: noindexIfPreview(applyContent(renderCaseStudyPage(t, x, apiUrl), caseFile(x.slug), content)) }); }
      for (const p of posts) this.emitFile({ type: 'asset', fileName: blogFile(p.slug), source: noindexIfPreview(applyContent(renderPostPage(template, p, posts, apiUrl), blogFile(p.slug), content)) });
    },
    async writeBundle(opts) {
      // Library images that published content uses are copied into the site at /media/.
      const names = mediaNames(content);
      if (names.length && apiUrl) {
        const dir = resolve(opts.dir ?? 'dist', 'media'); mkdirSync(dir, { recursive: true });
        for (const n of names) {
          try { const r = await fetch(`${apiUrl}/api/public/media/${n}`, { signal: AbortSignal.timeout(20_000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); writeFileSync(resolve(dir, n), Buffer.from(await r.arrayBuffer())); }
          catch (e) { this.warn(`Image ${n} could not be downloaded (${(e as Error).message}); it will be missing from the site.`); }
        }
      }
      const f = resolve(opts.dir ?? 'dist', 'sitemap.xml');
      if (existsSync(f)) {
        let xml = readFileSync(f, 'utf8'); const before = xml;
        if (posts.length) xml = addToSitemap(xml, posts);
        xml = addPagesToSitemap(xml, [...services.map((x: any) => ({ loc: pageUrl(serviceFile(x.slug)), date: x.publishedAt })), ...cases.map((x: any) => ({ loc: pageUrl(caseFile(x.slug)), date: x.publishedAt }))]);
        if (xml !== before) writeFileSync(f, xml);
      }
    },
  };
}

export default defineConfig(async ({ mode }) => {
  const apiUrl = (process.env.VITE_API_URL ?? '').replace(/\/+$/, '');
  const content = await loadContent(apiUrl);
  return {
    plugins: [apiBaseMeta(apiUrl), siteContent(content, apiUrl)],
    // Static files keep their own /assets folder (logos, main.js), so Vite's output goes to /_assets.
    build: { assetsDir: '_assets', rollupOptions: { input: pages } },
    server: { proxy: { '/api': 'http://localhost:4000' } },
  };
});
