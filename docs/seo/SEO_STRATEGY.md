# JD Web Studios: SEO Strategy, Architecture and 90-Day Plan

Objectives (1M+ impressions, 100k+ monthly organic clicks) are **long-term milestones, not guarantees**. No bots, artificial clicks, purchased links, doorway pages or keyword stuffing, ever.

## 1. URL architecture (recommendation)

Keep the existing flat `.html` URLs. They are canonical, linked and in the sitemap, and changing them adds risk for no ranking benefit. The proposed folder tree maps to current pages like this:

| Proposed | Decision |
|---|---|
| /services/ | Exists as `services.html` |
| website-development, ecommerce, redesign, maintenance | Covered by `websites.html` sections. Split out a page only when it has 600+ words of unique content, to avoid cannibalising `websites.html` |
| web-application-development, custom-software | `web-applications.html` (one page; "custom software" is the same intent) |
| saas-development | `saas-development.html` |
| seo | `seo-optimization.html` |
| ai-automation, business-automation | **Not created.** Not a published service yet (see report item 5) |
| /industries/* | `industries.html` is the hub. Create an indexable page for an industry only with real, specific content and a genuine example. Candidates in priority order: restaurants, healthcare/clinics, real estate, hotels, education, retail |
| /locations/udaipur, rajasthan, india | **One** Udaipur/Rajasthan section on `websites.html` first. Promote to its own page only if you can add real local substance (local projects, area-specific advice). No near-identical city pages |
| /resources, /blog, /case-studies, /portfolio, /pricing, /about, /contact | Exist (blog, portfolio, pricing, about, contact). Case studies publish only for real client work with permission |

Cannibalisation guard: one primary page per keyword group (see `KEYWORD_RESEARCH.csv`, column `target_page`).

## 2. International SEO

One domain, one English site (`lang="en"`, schema `en-IN`), no hreflang because no equivalent regional pages exist. Location is stated accurately (Udaipur, India; no foreign offices). International reach comes from content and positioning (remote delivery, English-language guides), not country clones. Before targeting USD/GBP markets, decide currency, payment, time-zone support and contract terms. Only then consider a single "working with international clients" page.

## 3. Authority and backlinks: 90-day plan

Principles: earn links by being useful. No bulk, paid or exchanged links.

| Days | Actions |
|---|---|
| 1-30 | Claim and complete Google Business Profile (Udaipur) and Bing Places. Create/complete profiles on GitHub, LinkedIn (founder + company), Clutch, GoodFirms, Product Hunt (for Blinxot). Choose genuine directories only; add the URLs to Organization `sameAs`. Ask 3-5 real past clients for a testimonial and, where happy, a link from their site |
| 31-60 | Publish 2-3 original resources that others would cite: e.g. "website cost in India" data from your own anonymised quotes, a free technical-SEO checklist, a launch-readiness template. Share in relevant communities (Indian startup/dev groups) by contributing, not spamming. Pitch 3-5 genuine guest contributions to Indian SMB/startup publications |
| 61-90 | Local Udaipur/Rajasthan business and startup bodies, college tech clubs, partner agencies (design, branding, marketing) for mutual referrals. Open-source or free-tool release (e.g. a small SEO/performance checker). Review links earned; disavow nothing unless Search Console shows a manual action |

Track: referring domains, branded search impressions, referral leads. Quality of links beats count.

## 4. Analytics and Search Console

Already in place: GA4 (`G-1TNSMMZQ70`) behind cookie consent, restricted to the real hostnames. Added: conversion events. To do (manual): verify Search Console (domain property) and Bing Webmaster Tools; link Search Console to GA4; mark Key events; add a "Lead source" field to JD Central leads (the contact form already sends `source: website-contact`) so organic leads can be reconciled with GA4. Tag Manager is optional and not needed at this size.

## 5. SEO reporting structure (for a future JD Central page)

Monthly report, built only from real exports (Search Console API + GA4). Sections: 1) Baseline (month 0 snapshot); 2) Impressions, clicks, CTR, average position, month over month; 3) Indexed pages vs sitemap pages; 4) Top queries and top landing pages; 5) Country and device split; 6) Pages gaining / losing impressions (diff vs previous month); 7) Keyword opportunities (queries at position 8-20 with impressions); 8) Content shipped vs plan; 9) Technical issues open/closed; 10) Conversions: organic sessions, `generate_lead`, `whatsapp_click`, `phone_click`, `email_click`, qualified leads, lead-to-client rate (the last two come from JD Central); 11) Next month's priorities. Suggested tables: `seo_snapshot(month, page, query, country, device, impressions, clicks, ctr, position)` and `seo_task(area, status, owner, due)`.

## 6. 90-day execution roadmap

| Days | Work |
|---|---|
| 1-15 | Deploy this change set after `npm test`. Verify Search Console + Bing, submit sitemap, record baseline. Mark GA4 Key events. Fix resume link. Resolve decisions (author byline, AI automation, sameAs). Fill search volumes in `KEYWORD_RESEARCH.csv` from real tools |
| 16-30 | Review the new service-page copy with your own project experience; add real examples. Add one named Udaipur/Rajasthan section to `websites.html`. Reconcile turnaround copy. Refresh the cost-in-India article with your own pricing data |
| 31-45 | Publish first 2 articles with named author: WD-03 (website vs web application) and WD-02 (choosing a company). Build the first industry page that you can back with a real example |
| 46-60 | Publish 2-3 more from the roadmap (COST-01, SEO-06, BG-02). Add contextual links from older posts. Review conversion path on mobile |
| 61-75 | Authority actions (section 3). Review Search Console: which pages gain impressions, which queries sit at positions 8-20 |
| 76-90 | Rewrite titles/descriptions of pages with high impressions and low CTR. Expand topics that are working. Plan the next quarter |

Quality gate for every article: a named author, original examples or data, sources for factual claims, internal links, a relevant CTA, and human review. Publish 2-4 per month, not 50 at once.
