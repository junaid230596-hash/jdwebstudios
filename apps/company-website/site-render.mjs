// Turns published website content from JD Central into the header, footer, banner and redirect pages.
// Every value is escaped here as well as validated by the API, so content can never inject markup.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const SAFE_HREF = /^(\/[A-Za-z0-9._~\-/]*(#[\w-]+)?|[a-z0-9][a-z0-9\-/]*\.html(#[\w-]+)?|https:\/\/[^\s"'<>]+|mailto:[^\s"'<>]+|tel:\+?[0-9]+)$/;
const imgSrc = (s) => (/^(https:\/\/[^\s"'<>]+|assets\/[A-Za-z0-9._\-/]+|media\/[a-z0-9][a-z0-9-]*\.(png|jpg|gif|webp))$/.test(String(s)) ? esc(s) : '');
const href = (h) => (SAFE_HREF.test(String(h)) ? esc(h) : '#');
const a = (l) => `<a href="${href(l.href)}">${esc(l.label)}</a>`;
const page = (h) => String(h).split('#')[0].replace(/^\//, '');

export function renderNav(nav, current, settings) {
  const logo = imgSrc(settings?.branding?.logo) || 'assets/logo-icon.png';
  const items = nav.items.filter((i) => i.enabled).map((i) => {
    const stem = page(i.href).replace(/\.html$/, '');
    // A section is current on its own page, on its sub-pages, and on its posts (blog-*.html).
    const here = page(i.href) === current || i.children?.some((c) => page(c.href) === current) || (stem !== 'index' && current.startsWith(`${stem}-`)) || (stem === 'services' && current.startsWith('service-')) ? ' aria-current="page"' : '';
    const link = `<a href="${href(i.href)}"${here}>${esc(i.label)}</a>`;
    if (!i.children?.length) return `<li>${link}</li>`;
    const kids = i.children.map((c) => (page(c.href) === current ? `<a href="${href(c.href)}" aria-current="page">${esc(c.label)}</a>` : a(c))).join('\n');
    return `<li class="has-drop">${link}\n<div class="dropdown">${kids}</div></li>`;
  }).join('\n');
  return `<nav class="navbar" aria-label="Main">
    <a href="index.html" class="brand">
      <img src="${logo}" alt="" class="brand-mark" width="54" height="36">
      JD Web Studios
    </a>
    <ul class="navlinks" id="navlinks">
${items}
    </ul>
    <div class="nav-actions">
      <a href="contact.html" class="btn btn-ghost btn-sm">Start Your Project</a>
      <button class="nav-toggle" id="navToggle" aria-label="Toggle menu" aria-expanded="false" aria-controls="navlinks">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
      </button>
    </div>
  </nav>`;
}

export function renderFooter(f, s) {
  const logo = imgSrc(s?.branding?.logo) || 'assets/logo-icon.png';
  const c = s?.contact ?? {}; const text = encodeURIComponent("Hi, I'd like to talk about a project.").replace(/'/g, '%27');
  const contact = [c.email && `<li><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></li>`,
    c.whatsapp && `<li><a href="https://wa.me/${esc(c.whatsapp)}?text=${text}" data-wa="Hi, I'd like to talk about a project.">Chat on WhatsApp</a></li>`,
    c.address && `<li>${esc(c.address)}</li>`].filter(Boolean).join('\n          ');
  const cols = f.columns.map((col) => `      <div>
        <h2 class="footer-title">${esc(col.title)}</h2>
        <ul>
${col.links.map((l) => `          <li>${a(l)}</li>`).join('\n')}
        </ul>
      </div>`).join('\n');
  return `<footer class="site">
  <div class="wrap">
    <div class="footer-grid">
      <div class="footer-brand">
        <div class="brand" style="color:#fff; margin-bottom:12px;"><img src="${logo}" alt="" class="brand-mark" width="63" height="42">JD Web Studios</div>
        <p>${esc(f.description)}</p>
      </div>
${cols}${contact ? `\n      <div>\n        <h2 class="footer-title">Contact</h2>\n        <ul>\n          ${contact}\n        </ul>\n      </div>` : ''}
    </div>
    <div class="footer-bottom">
      <span>© <span class="js-year"></span> ${esc(s?.copyright || 'JD Web Studios. All rights reserved.')}</span>
      <ul class="footer-legal">
${f.legal.map((l) => `        <li>${a(l)}</li>`).join('\n')}
      </ul>
    </div>
  </div>
</footer>`;
}

export function renderBanner(b) {
  if (!b?.enabled || !b.text) return '';
  const inner = b.link ? `<a href="${href(b.link)}">${esc(b.text)}</a>` : esc(b.text);
  return `<div class="announce" role="region" aria-label="Announcement">${inner}</div>`;
}

const waText = encodeURIComponent("Hi, I'd like to start a project with JD Web Studios.").replace(/'/g, '%27');
const phoneLabel = (d) => (/^91\d{10}$/.test(d) ? `+91 ${d.slice(2, 7)} ${d.slice(7)}` : `+${d}`);
const FALLBACK = { email: 'jdwebstudios@gmail.com', whatsapp: '918058408940' };

export function renderContactDetails(p, settings) {
  const c = { ...FALLBACK, ...(settings?.contact ?? {}) };
  const rows = [
    c.email && `<p><strong>Email:</strong> <a href="mailto:${esc(c.email)}" style="text-decoration:underline;">${esc(c.email)}</a></p>`,
    c.whatsapp && `<p><strong>WhatsApp:</strong> <a href="https://wa.me/${esc(c.whatsapp)}?text=${waText}" data-wa="Hi, I'd like to start a project with JD Web Studios." style="text-decoration:underline;">${esc(phoneLabel(c.whatsapp))}</a> (chat with us directly)</p>`,
    p.phone && `<p><strong>Phone:</strong> <a href="tel:+${esc(p.phone.replace(/[^0-9]/g, ''))}" style="text-decoration:underline;">${esc(p.phone)}</a></p>`,
    p.basedIn && `<p><strong>Based in:</strong> ${esc(p.basedIn)}</p>`,
    p.hours && `<p><strong>Hours:</strong> ${esc(p.hours)}</p>`,
    p.responseTime && `<p><strong>Response time:</strong> ${esc(p.responseTime)}</p>`,
    p.mapLink && `<p><a href="${href(p.mapLink)}" target="_blank" rel="noopener noreferrer" style="text-decoration:underline;">View on the map</a></p>`,
    p.social?.length && `<p><strong>Follow us:</strong> ${p.social.map((l) => `<a href="${href(l.href)}" target="_blank" rel="noopener noreferrer" style="text-decoration:underline;">${esc(l.label)}</a>`).join(' · ')}</p>`,
  ].filter(Boolean);
  return `<h3>Other ways to reach us</h3>\n      ${rows.join('\n      ')}`;
}

export function renderAboutCards(sections) {
  return sections.map((s, i) => `
    <div class="card reveal">
      ${i === 0 ? '<h2 class="sr-only">Who we are and what we do</h2>\n' : ''}<h3>${esc(s.title)}</h3>
      <p>${esc(s.text)}</p>${s.linkLabel && s.linkHref ? `\n      <a href="${href(s.linkHref)}" class="link" target="_blank" rel="noopener noreferrer">${esc(s.linkLabel)} <span aria-hidden="true">↗</span></a>` : ''}
    </div>`).join('');
}

const setMeta = (html, attr, name, value) => html.replace(new RegExp(`(<meta ${attr}="${name}" content=")[^"]*(")`), (_m, a, b) => `${a}${esc(value)}${b}`);
/** Search settings for existing pages. Only the fields that were filled in are changed; robots and the sitemap are never touched here. */
export function applySeo(html, file, seo) {
  const o = seo?.pages?.[file]; if (!o) return html; let out = html;
  if (o.title) out = out.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(o.title)}</title>`);
  if (o.title) { out = setMeta(out, 'property', 'og:title', o.title); out = setMeta(out, 'name', 'twitter:title', o.title); }
  if (o.description) { out = setMeta(out, 'name', 'description', o.description); out = setMeta(out, 'property', 'og:description', o.description); out = setMeta(out, 'name', 'twitter:description', o.description); }
  if (o.canonical && /^https:\/\/[^\s"'<>]+$/.test(o.canonical)) { out = out.replace(/(<link rel="canonical" href=")[^"]*(")/, (_m, a, b) => `${a}${esc(o.canonical)}${b}`); out = setMeta(out, 'property', 'og:url', o.canonical); }
  if (o.ogImage && imgSrc(o.ogImage)) { const img = absolute(o.ogImage); out = setMeta(out, 'property', 'og:image', img); out = setMeta(out, 'name', 'twitter:image', img); }
  return out;
}

// ---- Home page -------------------------------------------------------------------------------------------
const HOME_FINGERPRINTS = [['hero', 'class="hero"'], ['intro', 'chip-grid'], ['problems', 'Common problems'], ['services', 'id="services"'], ['work', 'Recent work'], ['why', 'Why JD Web Studios'], ['process', 'How it works'], ['tech', '>Technology<'],
  ['promise', 'The JD Web Studios promise'], ['pricing', '>Pricing<'], ['faq', '>Questions<'], ['testimonials', 'id="testimonials"'], ['cta', 'cta-band']];
const inner = (re, block, text) => block.replace(re, (_m, a, b) => `${a}${esc(text)}${b}`);
/** Edits the home page's text and the order and visibility of its sections. If the page no longer looks as expected, it is left exactly as it is. */
export function applyHomepage(html, hp) {
  const m = html.match(/(<main[^>]*>)([\s\S]*)(<\/main>)/); if (!m) return html;
  const blocks = m[2].match(/<section[\s\S]*?<\/section>/g) ?? [];
  const byId = {};
  for (const b of blocks) { const hit = HOME_FINGERPRINTS.filter(([, fp]) => b.includes(fp)); if (hit.length !== 1 || byId[hit[0][0]]) { console.warn('Home page sections were not recognised; leaving the page as it is.'); return html; } byId[hit[0][0]] = b; }
  if (HOME_FINGERPRINTS.some(([id]) => !byId[id])) { console.warn('Home page sections were not recognised; leaving the page as it is.'); return html; }
  const h = hp.hero; let hero = byId.hero;
  if (h.eyebrow) hero = inner(/(<div class="eyebrow">)[\s\S]*?(<\/div>)/, hero, h.eyebrow);
  if (h.heading) hero = inner(/(<h1>)[\s\S]*?(<\/h1>)/, hero, h.heading);
  if (h.lede) hero = inner(/(<p class="lede">)[\s\S]*?(<\/p>)/, hero, h.lede);
  hero = hero.replace(/(<div class="hero-actions">)([\s\S]*?)(<\/div>)/, (_m2, a, _b, c) => `${a}\n        <a href="${href(h.primaryHref)}" class="btn btn-primary">${esc(h.primaryLabel)}</a>${h.secondaryLabel && h.secondaryHref ? `\n        <a href="${href(h.secondaryHref)}" class="btn btn-ghost">${esc(h.secondaryLabel)}</a>` : ''}\n      ${c}`);
  const edited = { hero };
  for (const s of hp.sections) {
    let b = byId[s.id];
    if (s.id === 'cta') { const c = hp.cta; b = inner(/(<h2>)[\s\S]*?(<\/h2>)/, b, c.heading); b = c.text ? inner(/(<p>)[\s\S]*?(<\/p>)/, b, c.text) : b.replace(/\s*<p>[\s\S]*?<\/p>/, ''); b = b.replace(/(<a href=")[^"]*(" class="btn btn-primary">)[\s\S]*?(<\/a>)/, (_x, a, bb, cc) => `${a}${href(c.href)}${bb}${esc(c.label)}${cc}`); }
    else { if (s.eyebrow && /class="eyebrow"/.test(b)) b = inner(/(<div class="eyebrow"[^>]*>)[\s\S]*?(<\/div>)/, b, s.eyebrow); if (s.heading && /<h2/.test(b)) b = inner(/(<h2[^>]*>)[\s\S]*?(<\/h2>)/, b, s.heading); }
    edited[s.id] = b;
  }
  const out = [edited.hero, ...hp.sections.filter((s) => s.enabled).map((s) => edited[s.id])];
  return html.replace(m[0], () => `${m[1]}\n${out.join('\n\n')}\n\n${m[3]}`);
}

// ---- Branding, cookie notice, existing pages ---------------------------------------------------------------
const DEFAULT_OG = 'https://jdwebstudios.com/assets/og-image.png';
const mimeOf = (p) => ({ png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }[String(p).split('.').pop()] ?? 'image/png');
const shade = (hex, f) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('')}`;
const FONTS = { inter: "'Inter', sans-serif", serif: "Georgia, 'Times New Roman', serif", system: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" };
export function brandCss(b, typo) {
  const v = []; if (FONTS[typo?.headingFont]) v.push(`--font-display:${FONTS[typo.headingFont]};`); if (FONTS[typo?.bodyFont]) v.push(`--font-body:${FONTS[typo.bodyFont]};`); if (/^#[0-9a-fA-F]{6}$/.test(b?.accent ?? '')) v.push(`--accent:${b.accent};--accent-2:${shade(b.accent, 0.84)};`); if (/^#[0-9a-fA-F]{6}$/.test(b?.primary ?? '')) v.push(`--primary:${b.primary};--primary-2:${shade(b.primary, 1.15)};--ink-2:${b.primary};`);
  return v.length ? `:root{${v.join('')}}\n` : '';
}
export function applyBranding(html, file, settings, seoOverride) {
  const b = settings?.branding; let out = html;
  if (b?.favicon && imgSrc(b.favicon)) out = out.replace(/<link rel="icon"[^>]*>/, () => `<link rel="icon" href="${imgSrc(b.favicon)}" type="${mimeOf(b.favicon)}">`);
  if (b?.defaultOgImage && imgSrc(b.defaultOgImage) && !seoOverride?.ogImage) { const img = absolute(b.defaultOgImage); out = out.split(`content="${DEFAULT_OG}"`).join(`content="${esc(img)}"`); }
  if (brandCss(b, settings?.typography) && out.includes('class="navbar"') && out.includes('/styles/site.css')) out = out.replace(/(<link rel="stylesheet" href="\/styles\/site.css">)/, '$1\n<link rel="stylesheet" href="/styles/brand.css">');
  const c = settings?.cookie;
  if (c?.text && out.includes('id="cookieBanner"')) out = out.replace(/(<p class="cookie-text">)[\s\S]*?(<\/p>)/, (_m, a, e) => { const link = `<a href="${href(c.privacyHref || 'privacy-policy.html')}">Privacy Policy</a>`; const t = esc(c.text); return `${a}${t.includes('{privacy}') ? t.replace('{privacy}', link) : `${t} ${link}`}${e}`; });
  return out;
}

/** Optional team and milestones sections, placed before the location section. Nothing is added when both lists are empty. */
export function addAboutExtras(html, p) {
  const at = html.indexOf('<div class="eyebrow" style="justify-content:center;">Based in'); const start = at < 0 ? -1 : html.lastIndexOf('<section', at); if (start < 0) return html;
  const team = p.team?.length ? `<section>
  <div class="wrap">
    <h2>Our team</h2>
    <div class="grid-3" style="margin-top:24px;">${p.team.map((m) => `
      <div class="card reveal">${imgSrc(m.photo) ? `<img src="${imgSrc(m.photo)}" alt="${esc(m.name)}" loading="lazy" style="width:96px;height:96px;object-fit:cover;border-radius:50%;margin-bottom:12px;">` : ''}<h3>${esc(m.name)}</h3>${m.role ? `<p><strong>${esc(m.role)}</strong></p>` : ''}${m.bio ? `<p>${esc(m.bio)}</p>` : ''}</div>`).join('')}
    </div>
  </div>
</section>
` : '';
  const miles = p.milestones?.length ? `<section class="section-alt">
  <div class="wrap">
    <h2>Milestones</h2>
    <ul style="margin-top:24px;display:grid;gap:12px;">${p.milestones.map((m) => `<li><strong>${esc(m.year)}</strong> — ${esc(m.text)}</li>`).join('')}</ul>
  </div>
</section>
` : '';
  return `${html.slice(0, start)}${team}${miles}${html.slice(start)}`;
}

/** Keeps the Organization details in each page's structured data in step with the contact, branding and structured-data settings. */
export function applyStructuredData(html, settings) {
  if (!settings || !html.includes('#organization')) return html;
  return html.replace(/(<script type="application\/ld\+json">)(\{"@context":"https:\/\/schema.org","@graph":[\s\S]*?)(<\/script>)/, (whole, a, body, c) => {
    let d; try { d = JSON.parse(body); } catch { return whole; }
    const org = d['@graph']?.find((n) => String(n['@id'] ?? '').endsWith('#organization')); if (!org) return whole;
    const s = settings.structured ?? {}; if (settings.contact?.email) org.email = settings.contact.email; if (s.telephone) org.telephone = s.telephone; if (s.description) org.description = s.description;
    if (s.sameAs?.length) org.sameAs = s.sameAs; if (settings.branding?.logo && imgSrc(settings.branding.logo)) org.logo = { '@type': 'ImageObject', url: absolute(settings.branding.logo) };
    if (settings.branding?.defaultOgImage && imgSrc(settings.branding.defaultOgImage)) org.image = absolute(settings.branding.defaultOgImage);
    return `${a}${JSON.stringify(d).replace(/</g, '\\u003c')}${c}`; });
}

/** Text of the existing hand-written service pages. The number and order of cards cannot change. */
export function applyServicePage(html, file, sp) {
  const o = sp?.pages?.[file]; if (!o) return html; const m = html.match(/(<main[^>]*>)([\s\S]*)(<\/main>)/); if (!m) return html;
  let main = m[2]; const found = [...main.matchAll(/<div class="card reveal">[\s\S]*?<\/div>/g)];
  if (!found.length) { console.warn(`${file}: no cards found; text edits skipped.`); return html; }
  const contiguous = found.every((x, i) => i === 0 || main.slice(found[i - 1].index + found[i - 1][0].length, x.index).trim() === '');
  if (found.length !== o.cards.length && !contiguous) { console.warn(`${file}: cards are not in one run; adding or removing cards skipped.`); return html; }
  const edit = (block, c) => block.replace(/(<h3>)[\s\S]*?(<\/h3>)/, (_x, p, q) => `${p}${esc(c.title)}${q}`).replace(/(<\/h3>\s*<p>)[\s\S]*?(<\/p>)/, (_x, p, q) => `${p}${esc(c.text)}${q}`);
  // New cards copy the last existing card's structure; the first card keeps its hidden heading.
  const blocks = o.cards.map((c, i) => edit(found[i] ? found[i][0] : found[found.length - 1][0], c));
  const start = found[0].index; const end = found[found.length - 1].index + found[found.length - 1][0].length; const sep = found.length > 1 ? main.slice(found[0].index + found[0][0].length, found[1].index) : '\n    ';
  main = `${main.slice(0, start)}${blocks.join(sep)}${main.slice(end)}`;
  if (o.eyebrow) main = main.replace(/(<div class="eyebrow"[^>]*>)[\s\S]*?(<\/div>)/, (_x, p, q) => `${p}${esc(o.eyebrow)}${q}`);
  main = main.replace(/(<h1[^>]*>)[\s\S]*?(<\/h1>)/, (_x, p, q) => `${p}${esc(o.heading)}${q}`);
  if (o.lede) main = main.replace(/(<p class="lede">)[\s\S]*?(<\/p>)/, (_x, p, q) => `${p}${esc(o.lede)}${q}`);
  main = main.replace(/(<div class="cta-band reveal">[\s\S]*?<h2>)[\s\S]*?(<\/h2>)([\s\S]*?)(<\/div>)/, (_x, p, q, mid, d) => {
    const mid2 = o.ctaText ? mid.replace(/(<p>)[\s\S]*?(<\/p>)/, (_y, p1, p2) => `${p1}${esc(o.ctaText)}${p2}`) : mid.replace(/\s*<p>[\s\S]*?<\/p>/, '');
    return `${p}${esc(o.ctaHeading)}${q}${mid2.replace(/(<a href="[^"]*" class="btn btn-primary">)[\s\S]*?(<\/a>)/, (_y, a1, a2) => `${a1}${esc(o.ctaLabel)}${a2}`)}${d}`; });
  return html.replace(m[0], () => `${m[1]}${main}${m[3]}`);
}

/** Text and visibility of the existing portfolio cards, matched by the card's original name. */
export function applyPortfolioCards(html, pc) {
  const edits = pc?.cards; if (!edits || !Object.keys(edits).length) return html;
  return html.replace(/<div class="project-card reveal">([\s\S]*?)\n    <\/div>/g, (whole, body) => {
    const name = (body.match(/<h3>([\s\S]*?)<\/h3>/)?.[1] ?? '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").trim();
    const key = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); const o = edits[key]; if (!o) return whole;
    if (o.hidden) return '';
    let b = body.replace(/(<div class="project-tag">)[\s\S]*?(<\/div>)/, (_x, a, e) => `${a}${esc(o.tag)}${e}`).replace(/(<h3>)[\s\S]*?(<\/h3>)/, (_x, a, e) => `${a}${esc(o.name)}${e}`).replace(/(<\/h3>\s*<p>)[\s\S]*?(<\/p>)/, (_x, a, e) => `${a}${esc(o.description)}${e}`);
    b = b.replace(/(<div class="project-meta">)[\s\S]*?(<\/div>)/, (_x, a, e) => `${a}<strong>Tech:</strong> ${esc(o.tech)}<br><strong>Problem solved:</strong> ${esc(o.problem)}${e}`);
    return `<div class="project-card reveal">${b}\n    </div>`;
  });
}

/** Applies whatever has been published. Anything not published is left exactly as it is in the page file. */
export function applyContent(html, file, content) {
  // Only the standard JD Web Studios pages are touched. The 404 page and the demo sites have their own header and footer.
  if (file === '404.html') return html;
  let out = applyBranding(applySeo(html, file, content.seo), file, content.settings, content.seo?.pages?.[file]);
  out = applyStructuredData(out, content.settings);
  out = applyServicePage(out, file, content.service_pages);
  if (file === 'portfolio.html') out = applyPortfolioCards(out, content.portfolio_cards);
  if (file === 'index.html' && content.homepage) out = applyHomepage(out, content.homepage);
  const standard = (block, marker) => block.includes('JD Web Studios') && block.includes(marker);
  if (content.navigation) out = out.replace(/<nav class="navbar"[\s\S]*?<\/nav>/, (m) => (standard(m, 'id="navlinks"') ? renderNav(content.navigation, file, content.settings) : m));
  if (content.footer) out = out.replace(/<footer class="site">[\s\S]*?<\/footer>/, (m) => (standard(m, 'footer-grid') ? renderFooter(content.footer, content.settings) : m));
  if (file === 'contact.html' && content.contact_page) {
    const p = content.contact_page;
    out = out.replace(/(<h1 id="start"[^>]*>)[\s\S]*?(<\/h1>)/, (_m, a, b) => `${a}${esc(p.heading)}${b}`)
      .replace(/<h3>Other ways to reach us<\/h3>[\s\S]*?Response time[\s\S]*?<\/p>/, () => renderContactDetails(p, content.settings));
  }
  if (file === 'about.html' && content.about_page) {
    const p = content.about_page;
    out = out.replace(/(<h1 style="max-width:20ch;">)[\s\S]*?(<\/h1>)/, (_m, a, b) => `${a}${esc(p.heading)}${b}`)
      .replace(/(<p class="lede">)[\s\S]*?(<\/p>)/, (_m, a, b) => `${a}${esc(p.lede)}${b}`)
      .replace(/(<section style="padding-top:0;">\s*<div class="wrap grid-2">)[\s\S]*?(\n  <\/div>\n<\/section>\n<section class="section-alt">)/, (_m, a, b) => `${a}${renderAboutCards(p.sections)}${b}`)
      .replace(/(<div class="eyebrow" style="justify-content:center;">Based in<\/div>\s*<h2>)[\s\S]*?(<\/h2>)/, (_m, a, b) => `${a}${esc(p.locationHeading)}${b}`);
  }
  if (file === 'about.html' && (content.about_page?.team?.length || content.about_page?.milestones?.length)) out = addAboutExtras(out, content.about_page);
  const banner = renderBanner(content.settings?.announcement);
  if (banner && out.includes('class="site"')) out = out.replace(/<body[^>]*>/, (m) => `${m}\n${banner}`);
  return out;
}

/** Small pages that send visitors on. They are marked noindex so only the destination is indexed. */
export function redirectPages(rules, existing) {
  const have = new Set(existing);
  return (rules ?? []).flatMap((r) => {
    const from = String(r.from).replace(/^\//, ''); const file = from.endsWith('.html') ? from : `${from}.html`;
    if (!from || have.has(file) || have.has(`${from}/index.html`) || !SAFE_HREF.test(String(r.to))) return [];
    const to = href(r.to);
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Redirecting…</title><meta name="robots" content="noindex"><link rel="canonical" href="${to}"><meta http-equiv="refresh" content="0;url=${to}"></head><body><p>This page has moved. <a href="${to}">Continue</a>.</p></body></html>`;
    return from.endsWith('.html') ? [{ file, html }] : [{ file, html }, { file: `${from}/index.html`, html }];
  });
}

// ---- Blog ----------------------------------------------------------------------------------------------
const SITE = (process.env.SITE_URL || 'https://jdwebstudios.com').replace(/\/+$/, '');
const monthYear = (iso) => new Date(iso).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
const absolute = (p) => (/^https:\/\//.test(p) ? p : `${SITE}/${String(p).replace(/^\//, '')}`);
export const blogFile = (slug) => `blog-${slug}.html`;
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

export function renderPostPage(template, post, all, apiUrl) {
  const file = blogFile(post.slug); const url = `${SITE}/${file}`;
  const seoTitle = post.seoTitle || `${post.title} | JD Web Studios`; const description = post.seoDescription || post.excerpt;
  const og = post.featuredImage ? absolute(post.featuredImage) : `${SITE}/assets/og-image.png`;
  const related = all.filter((p) => p.slug !== post.slug && p.category === post.category).slice(0, 3);
  const body = (post.featuredImage ? `<figure><img src="${imgSrc(post.featuredImage)}" alt="${esc(post.featuredAlt)}" loading="lazy" style="max-width:100%;height:auto;border-radius:12px;"></figure>\n` : '') + post.html +
    (related.length ? `\n<h2>Related articles</h2>\n<ul>${related.map((p) => `<li><a href="${esc(blogFile(p.slug))}">${esc(p.title)}</a></li>`).join('')}</ul>` : '');
  const article = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title, description, datePublished: String(post.publishedAt).slice(0, 10), author: { '@type': 'Organization', name: post.author }, publisher: { '@type': 'Organization', name: 'JD Web Studios' }, mainEntityOfPage: url, ...(post.featuredImage ? { image: og } : {}) };
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Home', `${SITE}/`], ['Blog', `${SITE}/blog.html`], [post.title, url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) };
  const v = { seoTitle: esc(seoTitle), description: esc(description), url: esc(url), ogImage: esc(og), ogAlt: esc(post.featuredAlt || post.title), category: esc(post.category), title: esc(post.title),
    dateLabel: esc(monthYear(post.publishedAt)), minutes: String(post.minutes), author: esc(post.author), body, articleJson: json(article), breadcrumbJson: json(crumbs) };
  const html = template.replace(/\{\{(\w+)\}\}/g, (_, k) => v[k] ?? '');
  return apiUrl ? html.replace('</head>', `<meta name="api-base" content="${esc(apiUrl)}">\n</head>`) : html;
}

export function renderBlogCard(p) {
  return `<div class="blog-card reveal">
        <div class="blog-meta"><span class="cat">${esc(p.category)}</span><span>·</span><span>${esc(monthYear(p.publishedAt))}</span><span>·</span><span>${p.minutes} min read</span></div>
        <h3>${esc(p.title)}</h3>
        <p>${esc(p.excerpt)}</p>
        <a href="${esc(blogFile(p.slug))}" class="link">Read the article <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>
      </div>`;
}
export const injectBlogCards = (html, posts) => (posts.length ? html.replace(/<div class="wrap grid-3">/, (m) => `${m}\n${posts.map(renderBlogCard).join('\n')}`) : html);
export function addToSitemap(xml, posts) {
  const add = posts.map((p) => ({ loc: `${SITE}/${blogFile(p.slug)}`, p })).filter((x) => !xml.includes(`<loc>${x.loc}</loc>`))
    .map((x) => `  <url><loc>${x.loc}</loc><lastmod>${String(x.p.publishedAt).slice(0, 10)}</lastmod></url>`).join('\n');
  return add ? xml.replace('</urlset>', `${add}\n</urlset>`) : xml;
}

// ---- Services and portfolio -----------------------------------------------------------------------------
export const serviceFile = (slug) => `service-${slug}.html`;
export const caseFile = (slug) => `portfolio-${slug}.html`;
const fill = (template, v, apiUrl) => { const html = template.replace(/\{\{(\w+)\}\}/g, (_, k) => v[k] ?? ''); return apiUrl ? html.replace('</head>', `<meta name="api-base" content="${esc(apiUrl)}">\n</head>`) : html; };
const arrow = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

export function renderServicePage(template, s, apiUrl) {
  const url = `${SITE}/${serviceFile(s.slug)}`; const seoTitle = s.seoTitle || `${s.title} | JD Web Studios`; const description = s.seoDescription || s.summary;
  const sec = s.secondaryLabel && s.secondaryHref ? `<a href="${href(s.secondaryHref)}" class="btn btn-ghost">${esc(s.secondaryLabel)}</a>` : '';
  const main = `<section class="hero" style="padding-bottom:50px;">
  <div class="wrap">
    <div class="eyebrow">${esc(s.eyebrow || s.title)}</div>
    <h1 style="max-width:20ch;">${esc(s.heading)}</h1>${s.lede ? `\n    <p class="lede">${esc(s.lede)}</p>` : ''}
    <div class="hero-actions"><a href="contact.html" class="btn btn-primary">Get a Quote</a>${sec}</div>
  </div>
</section>
<section style="padding-top:0;">
  <div class="wrap grid-3">
${s.cards.map((c, i) => `    <div class="card reveal">${i === 0 ? '<h2 class="sr-only">What is included</h2>\n' : ''}<h3>${esc(c.title)}</h3><p>${esc(c.text)}</p></div>`).join('\n')}
  </div>
</section>${s.faqs?.length ? `
<section>
  <div class="wrap">
    <h2>Frequently asked questions</h2>
    <div class="grid-2" style="margin-top:24px;">
${s.faqs.map((f) => `      <div class="card reveal"><h3>${esc(f.q)}</h3><p>${esc(f.a)}</p></div>`).join('\n')}
    </div>
  </div>
</section>` : ''}${s.ctaTitle ? `
<section class="section-alt">
  <div class="wrap">
    <div class="cta-band reveal">
      <h2>${esc(s.ctaTitle)}</h2>${s.ctaText ? `\n      <p>${esc(s.ctaText)}</p>` : ''}
      <a href="contact.html" class="btn btn-primary">${esc(s.ctaLabel || 'Get in touch')}</a>
    </div>
  </div>
</section>` : ''}
`;
  const schema = { '@context': 'https://schema.org', '@type': 'Service', serviceType: s.title, provider: { '@type': 'Organization', name: 'JD Web Studios' }, areaServed: 'IN' };
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Home', `${SITE}/`], ['Services', `${SITE}/services.html`], [s.title, url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) };
  return fill(template, { seoTitle: esc(seoTitle), description: esc(description), url: esc(url), main, schemaJson: json(schema), breadcrumbJson: json(crumbs) }, apiUrl);
}

const icon = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/></svg>';
export const renderServiceCard = (s) => `    <div class="card reveal">
      ${icon}
      <h3>${esc(s.title)}</h3>
      <p>${esc(s.summary)}</p>
      <a href="${esc(serviceFile(s.slug))}" class="link">Explore ${esc(s.title)} ${arrow}</a>
    </div>`;
export function injectServiceCards(html, services) {
  if (!services.length) return html;
  const open = html.indexOf('<div class="wrap grid-2">'); if (open < 0) return html;
  const close = html.indexOf('\n  </div>\n</section>', open); if (close < 0) return html;
  return `${html.slice(0, close)}\n${services.map(renderServiceCard).join('\n')}${html.slice(close)}`;
}

export function renderProjectCard(p) {
  const target = p.caseStudyHtml ? { href: caseFile(p.slug), label: 'View Case Study' } : p.url ? { href: p.url, label: 'View Project' } : null;
  const thumb = p.image ? `<div class="project-thumb"><img src="${imgSrc(p.image)}" alt="${esc(p.name)}" loading="lazy" style="width:100%;height:100%;object-fit:cover;"></div>`
    : `<div class="project-thumb"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="3" y="4" width="18" height="14" rx="2"/><path d="M3 9h18"/></svg></div>`;
  const meta = [p.tech && `<strong>Tech:</strong> ${esc(p.tech)}`, p.problem && `<strong>Problem solved:</strong> ${esc(p.problem)}`].filter(Boolean).join('<br>');
  return `<div class="project-card reveal">
      ${thumb}
      <div class="project-body">
        <div class="project-tag">${esc(p.tag)}</div>
        <h3>${esc(p.name)}</h3>
        <p>${esc(p.description)}</p>${meta ? `\n        <div class="project-meta">${meta}</div>` : ''}${target ? `\n        <a href="${href(target.href)}" class="btn btn-ghost btn-sm">${target.label}</a>` : ''}
      </div>
    </div>`;
}
export const injectProjectCards = (html, projects) => (projects.length ? html.replace(/<div class="wrap grid-3">/, (m) => `${m}\n${[...projects].sort((a, b) => Number(b.featured) - Number(a.featured)).map(renderProjectCard).join('\n')}`) : html);

export function renderCaseStudyPage(template, p, apiUrl) {
  const url = `${SITE}/${caseFile(p.slug)}`; const seoTitle = p.seoTitle || `${p.name} | JD Web Studios`; const description = p.seoDescription || p.description;
  const og = p.image ? absolute(p.image) : `${SITE}/assets/og-image.png`;
  const article = { '@context': 'https://schema.org', '@type': 'CreativeWork', name: p.name, description, creator: { '@type': 'Organization', name: 'JD Web Studios' }, url };
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Home', `${SITE}/`], ['Portfolio', `${SITE}/portfolio.html`], [p.name, url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) };
  const body = `${p.image ? `<figure><img src="${imgSrc(p.image)}" alt="${esc(p.name)}" loading="lazy" style="max-width:100%;height:auto;border-radius:12px;"></figure>\n` : ''}${p.caseStudyHtml}${p.url ? `\n<p><a href="${href(p.url)}" class="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer">Visit the project</a></p>` : ''}`;
  return fill(template, { seoTitle: esc(seoTitle), description: esc(description), url: esc(url), ogImage: esc(og), ogAlt: esc(p.name), tag: esc(p.tag), title: esc(p.name), metaSpans: p.tech ? `<span>${esc(p.tech)}</span>` : '', body, articleJson: json(article), breadcrumbJson: json(crumbs) }, apiUrl);
}
export function addPagesToSitemap(xml, urls) {
  const add = urls.filter((x) => !xml.includes(`<loc>${x.loc}</loc>`)).map((x) => `  <url><loc>${x.loc}</loc><lastmod>${String(x.date).slice(0, 10)}</lastmod></url>`).join('\n');
  return add ? xml.replace('</urlset>', `${add}\n</urlset>`) : xml;
}
export const pageUrl = (file) => `${SITE}/${file}`;

/** Names of library images that published content points to, so only those are copied into the site. */
export const mediaNames = (content) => [...new Set((JSON.stringify(content ?? {}).match(/media\/[a-z0-9][a-z0-9-]*\.(?:png|jpg|gif|webp)/g) ?? []).map((m) => m.slice(6)))];
