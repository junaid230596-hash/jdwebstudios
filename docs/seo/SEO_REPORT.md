# JD Web Studios: SEO Audit, Implementation and Testing Report

**Scope:** `apps/company-website` (the public site). **Date:** 21 Dec 2026.
**Method:** every `.html` file was parsed and audited programmatically (`docs/seo/audit.py` and `docs/seo/validate.py` are repeatable: run `python3 docs/seo/validate.py` from the repo root), the build was run with Vite, and pages were rendered at 375px and 1280px.
**Not possible from here:** live crawling of jdwebstudios.com, Google Search Console / Analytics data, PageSpeed/CrUX field data, Google's Rich Results Test, keyword volumes. Anything needing those is marked **manual**.

## 1. Baseline findings

The site was already in better shape than most: one H1 per page, no duplicate titles/descriptions/canonicals, a valid sitemap (22 URLs, none dead), correct `noindex` on the 14 concept-demo pages and 404, self-hosted fonts, strong security headers, consent-gated GA4, and Organization/WebSite/Breadcrumb/Service/FAQ/Person/BlogPosting schema. No accidental noindex on any indexable page. The gaps were depth, linking, targeting and measurement.

## 2. Audit: issues, severity, status

| # | Severity | Problem | Affected URLs | SEO impact | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | High | Service pages thin (about 140-185 words of main copy) and barely linked (3 internal links) | websites, web-applications, saas-development, seo-optimization | Weak topical depth; little internal equity | Added FAQ + related-links sections from facts already on the site. Main copy now 330-440 words; 5-9 internal links | **Fixed** (further depth needs your case studies) |
| 2 | High | Titles/descriptions lacked service + location keywords (e.g. "Website Development \| JD Web Studios", portfolio 26 chars) | 12 pages | Lower relevance and CTR | Rewrote titles/descriptions; OG/Twitter synced | **Fixed** |
| 3 | High | No conversion tracking (WhatsApp, form, email, phone) | All | Cannot tie SEO to leads | GA4 events added, consent-gated, no personal data | **Fixed in code; mark as Key events in GA4 (manual)** |
| 4 | High | Public developer note and broken link to `assets/Junaid-Sheikh-Resume.pdf` | founder.html | Broken link, unprofessional copy | Needs your PDF or removal of the section | **Open (manual)** |
| 5 | High | "AI automation" is a target but is not a published service or page | n/a | Cannot rank for a service you do not describe | Decision needed (see section 6) | **Open (decision)** |
| 6 | Medium | Blog posts had 1 inbound link each and no related links | 4 posts | Poor discovery and topical clustering | Related reading and services block on every post | **Fixed** |
| 7 | Medium | Homepage title/H1 did not state what you do ("Digital Agency & Software Products") | index.html | Weak primary-topic signal | New title, description, H1, eyebrow | **Fixed** |
| 8 | Medium | BlogPosting schema lacked image, dateModified, publisher reference | 4 posts | Fewer eligible rich-result properties | Added | **Fixed** (also see #12) |
| 9 | Medium | Organization schema lacked telephone, contactPoint, founder; no sameAs | all pages | Thinner entity data | Added telephone, contactPoint, founder | **Partly fixed; sameAs needs your profile URLs (manual)** |
| 10 | Medium | Every sitemap `lastmod` identical (2026-11-28) | sitemap.xml | Weakens freshness signal | Updated to real change date for pages edited | **Fixed now; recommend generating from real dates at build** |
| 11 | Medium | No indexable industry pages (demos are noindex, correctly) | industries.html | Missed industry queries | Roadmap only. Needs real expertise/examples, not clones | **Planned** |
| 12 | Medium | Posts show "JD Web Studios" as the byline; no named human author (E-E-A-T) | 4 posts | Weaker trust signals | Schema kept matching the visible byline. If posts are by Junaid, add a visible byline linking to founder.html and I will update schema | **Open (decision)** |
| 13 | Medium | Inconsistent turnaround copy: FAQ "1-2 weeks", pricing "5-7 days" / "1-6 weeks" | faq, pricing | Mixed expectations | New FAQs avoid contradicting either; reconcile the source copy | **Open (copy)** |
| 14 | Low | `blog-local-seo-checklist` title 66 chars; `terms-conditions` description 61 chars | 2 | Possible truncation | Left as is | Open, minor |
| 15 | Low | URLs end in `.html` | all | Cosmetic | Not changed on purpose: all canonicals, links and sitemap depend on it, and changing it risks the "do not break URLs" rule | Deliberate |
| 16 | Low | No hreflang | all | None | Correct: no equivalent regional pages exist | Deliberate |
| 17 | Info | Only logos as images (decorative `alt=""`, dimensions set) | all | None | When blog images are added: alt text, width/height, lazy-load below the fold only | n/a |
| 18 | Info | Performance | all | Likely good | Static HTML, ~26 KB CSS, ~10 KB JS at end of body, preloaded self-hosted fonts. **Needs real PageSpeed/CrUX data after launch (manual)** | Unmeasured |

**Concept demos:** `noindex, nofollow` is the right call (they are labelled concepts, not client work). Do not block them in robots.txt, or Google cannot see the noindex.

## 3. What was implemented

- **Metadata** on 12 pages: title, description, OG and Twitter kept identical. Added `og:locale=en_IN` and `max-image-preview:large` on all 22 indexable pages.
- **Homepage:** title "JD Web Studios | Web Development & SaaS Agency, India"; H1 "Websites, Web Apps & SaaS That Grow Your Business."; eyebrow "Web Development & SaaS Agency". The "Blinxot" mention was dropped from the meta description only (still on-page) to make room for service keywords.
- **Structured data (all valid JSON, no ratings/reviews/awards):** Organization (telephone, ContactPoint, founder), BlogPosting (image, dateModified, publisher reference, inLanguage), Service (stable `@id`, url, description, provider reference). LocalBusiness-specific fields not added beyond what is already published.
- **Service pages:** FAQ and "Related services and guides" sections. Every answer is taken from facts already on your pricing/FAQ/process pages. One new policy statement: SEO page says rankings cannot be guaranteed. **Please confirm you are happy with that wording.**
- **Blog posts:** "Related reading and services" lists.
- **Tracking (`main.js`, `lead-form.js`):** `whatsapp_click`, `email_click`, `phone_click`, `contact_cta_click`, `generate_lead`. They fire only when analytics loaded after cookie consent. Payload: page path, link location, and for leads the service category. No name, email or phone is ever sent.
- **Sitemap:** `lastmod` updated for edited pages.
- **Unchanged on purpose:** URLs, redirects, robots.txt, headers/CSP (already compliant with the new code), navigation, pricing, contact details, design, forms, build setup, CMS renderer.

## 4. Testing report

| Test | Result |
|---|---|
| Parse all 37 HTML files | pass |
| Indexable pages: self-referencing canonical, in sitemap, 1 H1, OG title/description/url match | **0 errors** |
| noindex pages absent from sitemap; sitemap URLs all map to real files | pass |
| JSON-LD parses; required fields present; no forbidden properties; breadcrumb positions valid | pass |
| Duplicate element IDs | none |
| `node --check` on edited JS | pass |
| `vite build` (scratch copy, Vite 5.4.21) | pass, all pages emitted |
| Render at 375px and 1280px: no horizontal scroll on home, 3 service pages, blog post, pricing | pass |
| GA4 events with stubbed `gtag` in a browser: WhatsApp, email, lead submit | pass, payloads contain no personal data |
| Not run | Rich Results Test, PageSpeed, Search Console, the repo's `predeploy-check.mjs` (needs a git repo) and the repo's existing automated test suite (needs `npm ci` for all workspaces). **Run `npm test` and the predeploy check before deploying.** |

## 5. Files changed (25, plus new docs)

HTML (22): index, services, websites, web-applications, saas-development, seo-optimization, pricing, portfolio, process, contact, faq, products, about, founder, industries, blog, privacy-policy, terms-conditions, and the 4 blog posts (blog-local-seo-checklist, blog-saas-mvp-vs-full-product, blog-website-cost-india, blog-website-redesign-signs). Of these, privacy/terms/about/founder/industries/blog changed only by `og:locale`, robots tag and the Organization schema fields.
Other: `public/assets/main.js`, `public/assets/lead-form.js`, `public/sitemap.xml`.
New: `docs/seo/` (this report, `SEO_STRATEGY.md`, `KEYWORD_RESEARCH.csv`, `CONTENT_ROADMAP_50.md`).

## 6. Manual actions and decisions for you

1. **Verify the site** in Google Search Console and Bing Webmaster Tools, submit `https://jdwebstudios.com/sitemap.xml`, and record the baseline (impressions, clicks, indexed pages). Nothing in section 7 of the strategy can be measured until this is done.
2. **GA4:** in Admin, mark `generate_lead`, `whatsapp_click`, `phone_click`, `email_click` as Key events.
3. **JD Central overrides:** per-page SEO settings stored in JD Central (the `seo` content key) override HTML values at build. Check no stale override is reverting the new titles/descriptions.
4. **Resume PDF** (item 4): upload it or remove the section.
5. **Author decision** (item 12) and **sameAs** (item 9): give me the LinkedIn/GitHub/company profile URLs you want public.
6. **AI automation** (item 5): decide whether it is a real, deliverable service. If yes, I can add a service page and schema. Not done, because I will not describe a service that is not offered.
7. **International targeting:** the site prices in INR, serves "IN" in schema and has no foreign offices (correctly). Targeting US/UK/CA/AU/UAE needs your decisions on currency, billing, support hours and contracts first. Until then, I recommend one global English site, no country-clone pages, and no hreflang.
8. **Deploy** after `npm test`, then request indexing for the changed pages and validate schema in the Rich Results Test.
