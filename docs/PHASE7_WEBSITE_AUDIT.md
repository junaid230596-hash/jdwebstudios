# Phase 7: public website audit (JD Web Studios)

Source audited: `apps/company-website` from the newest project version (static multi-page site, Vite build, no framework). **Nothing was changed.**
Method: all 36 HTML files read by script and in Chromium at 375px (phone) and 1280px (desktop), accessibility checked with axe-core (WCAG 2.1 A/AA + best practice), contact form tested end to end against the real API, content and claims read. The live site (jdwebstudios.com) as deployed was not inspected.

## 1. Verdict
A clean, honest, fast-loading small-business site. No sideways scrolling on any page at either size, no script errors, no fabricated clients or testimonials, a working contact form, consent-gated analytics, strong security headers. The work needed is **accessibility (colour contrast), tap-target size, a broken resume link, structured data, page weight from duplicated CSS, legal-page gaps, and a few facts and positioning choices only you can decide.** It does not yet present JD Web Studios as an "international" agency (see section 6).

## 2. What is already good (keep)
- 36 pages: 21 public pages in the sitemap, 14 industry concept pages (deliberately hidden from search), a 404 page. Portfolio labels each item honestly ("Concept / Demo Project", "Internal Prototype"). Scan for invented numbers of clients/projects/years, awards, testimonials, "trusted by", certifications, partnerships, offices: **none found**.
- Contact form works: on phone and desktop the visitor sees the thank-you message and the lead appears in JD HQ (source `website-contact`, stage New lead). Honeypot present.
- No sideways scroll, CLS about 0.01, mobile menu button is 44px with correct expanded state, skip link, `lang`, landmarks (header/main/footer), labelled fields.
- Canonical, description, Open Graph and Twitter tags on all 21 indexable pages, no duplicate titles or descriptions, valid JSON-LD on every page, robots.txt and sitemap.xml correct, Blinxot linked to `https://blinxot.jdwebstudios.com` from 7 pages.
- Analytics (Google Analytics) loads only after the visitor accepts the cookie banner. CSP, HSTS, frame, referrer and permissions headers are set.

## 3. Findings, most important first
### Fix soon (accessibility, usability, broken things)
1. **Brand orange fails colour contrast on every page** (axe "serious"): white text on the orange buttons is 3.13:1 and orange small headings on light backgrounds are 2.8 to 2.9:1; WCAG needs 4.5:1. 139 elements on phone, 193 on desktop. Fix: use a darker orange for text and buttons; `#b2500d` gives 5.19:1 with white and at least 4.59:1 on every light background used. Same look, slightly deeper. **Needs your OK on the colour.**
2. **Resume link is broken** on `founder.html` (twice): `assets/Junaid-Sheikh-Resume.pdf` does not exist, so visitors get a 404. Either add the file (a resume PDF is public and carries personal details; your decision) or remove the links.
3. **Tap targets under 44px** (your own standard): 118 controls on a phone. About 180 footer and in-text links are 16 to 19px tall, 20 buttons are 40px, small links 24px, the logo link 36px, and checkboxes are 13 to 22px. Fix with padding and `min-height`, no visual redesign.
4. **Navigation is not marked as navigation** (it is a `div`, so no `<nav>` landmark on any page); content outside landmarks on every page; footer headings jump from h2 to h4 on 27 pages and many pages jump from h1 to h3; the pricing table scrolls on a phone but cannot be reached by keyboard; the logo's text is repeated by its alt text on 22 pages. All small, mechanical fixes.
5. **WhatsApp buttons have no address until JavaScript runs** (they are `#`). It works for normal visitors. Putting the real `wa.me` link in the HTML makes it work for everyone and is better for crawlers.

### Performance
6. **67% of all HTML is CSS repeated inside every page** (685 KB of 1,008 KB; 17 slightly different copies). Each page re-downloads its own styles and the browser can never cache them, and it forces `style-src 'unsafe-inline'` in the security policy. Moving styles into shared cached files removes both problems. Pages are otherwise small (home page 47 KB, 11.5 KB compressed).
7. **Images are far too heavy for how they are used:** logo icon 144 KB shown at 54x36 pixels, favicon 69 KB (should be a few KB), og-image 135 KB, and `logo-full.png` (452 KB) is not used by any page. Resize and compress.
8. **Fonts come from Google's servers** with a render-blocking stylesheet on every page (14 different font families across the concept pages). Self-hosting the fonts removes a third-party dependency and speeds first paint. Real-world speed (Lighthouse / Core Web Vitals) could not be measured here: this machine is offline, so the local timings (about 120 to 220 ms) are not meaningful.

### Search visibility and structured data
9. Structured data is thin: every page says `ProfessionalService` (name, URL, email, Udaipur/Rajasthan/India) but there is **no logo, no social profiles, no founder (Person), no site name (WebSite), no breadcrumbs**, and no phone. Blog posts and the FAQ are already marked up correctly.
10. Sitemap has no last-modified dates. The 404 page has no `noindex`. The 14 concept pages have no description or sharing preview (fine while hidden from search, poor when someone shares one). Five blog titles are 80 to 86 characters (search results cut them); five pages have very short titles ("FAQ | JD Web Studios"). Internal links point to `index.html` as well as `/` (the canonical tag already covers this).

### Content, legal and contact (your input needed)
11. **Positioning conflicts with the goal.** The founder page says "Open to Work: Entry-Level Technology Roles" and "aspiring software developer"; the master prompt wants a professional international agency and the operator behind Blinxot. A visitor reads both. This is a business decision, not a technical one.
12. **Blinxot facts need checking.** The portfolio card says Blinxot is a "multi-tenant SaaS platform built for the Indian SMB market" using "Razorpay" and "Neon". My audit of the Blinxot code found manual payment verification (no payment gateway, by your decision) and deployment guides for Supabase/Render/Vercel. The founder page says "In Development" while the home page and product audit describe a working product. Confirm the status and technology before anything is rewritten.
13. **Pages the master prompt lists that do not exist:** Solutions, Case Studies, Industries. Honest options: an Industries page that groups the 14 concept builds and says plainly they are concepts; one case study only if it is real (the Blinxot build story could be); Solutions merged into Products. Nothing will be invented.
14. **Privacy policy gaps** (not legal advice; have a lawyer review for India's data protection law): it does not name Google Analytics although the site uses it after consent; no named contact for complaints; no plain way to withdraw consent. **Terms** lack governing law and jurisdiction, refunds, and ownership of delivered work.
15. **Contact details:** the WhatsApp number (+91 80584 08940) exists only inside a script and the contact email is a Gmail address; no phone number is shown anywhere and there is no call link. Both are preserved as they are. Decide whether to show the number and whether to use an address at your own domain.

## 4. Master prompt page list against what exists
Homepage yes | About yes | Founder yes (see 11) | Services yes (hub + 4 service pages) | Solutions no | Portfolio yes | Case studies no | Industries no hub (14 concept pages exist) | Blinxot yes (Products page, plus links to the real subdomain) | Contact yes | Blog yes (4 posts) | Privacy yes (see 14) | Terms yes (see 14) | also Pricing, Process, FAQ.
Required items: preserve contact form (verified working), contact info (kept), domain and hosting (untouched), Blinxot link (present), mobile experience (no overflow; tap targets to fix), page speed (see 6 to 8), accessibility (see 1 to 4), structured data (9), metadata and sharing tags (present), robots.txt and sitemap.xml (valid; add dates), analytics (consent-gated), separate from the internal dashboard (yes).

## 5. Proposed work, in order (each step ends with a re-run of these same checks)
A. **Accessibility and usability** (items 1 to 5): darker orange token, 44px targets, `<nav>`, landmarks, headings, keyboard-reachable table, alt text, real WhatsApp link, resume decision. Goal: axe reports zero serious or critical issues on all 36 pages at both sizes, no control under 44px, no sideways scroll, contact form still passes.
B. **Search** (9, 10): richer structured data using only facts that are already on the site, sitemap dates, noindex on 404, titles. Goal: all JSON-LD validates; sitemap matches pages; build links crawl clean.
C. **Speed** (6 to 8): shared cached CSS, lighter images, self-hosted fonts, then remove `unsafe-inline` from the security policy. Goal: total HTML under 300 KB, no external font request, logo/favicon under 20 KB each, same look (side-by-side screenshots).
D. **Content and legal** (11 to 15): only after your answers; legal text only as a draft for a lawyer.
Rules I will follow: back up first, change source only, no deployment, no change to the contact form, domain or hosting, nothing invented, all checks re-run and reported.

## 6. Questions for you
1. Approve steps A, B and C (including the darker orange `#b2500d` for text and buttons)?
2. Resume: add the PDF, or remove both links?
3. Founder page: keep "Open to Work: Entry-Level" and "aspiring developer", or reposition as founder of an agency and product company?
4. Blinxot: what is the true public status (live / in development) and its real technology and payment approach, for the portfolio and founder pages?
5. Industries and case study pages: build an Industries hub for the concept pages? Is the Blinxot build story OK as the one case study?
6. Show the WhatsApp number and a call link on the contact page? Move from a Gmail address to one at your own domain?

## 7. Not verified
The deployed site and its real headers and redirects (www, http), real-network speed and Core Web Vitals, Safari and real phones, screen-reader use, Search Console and indexing status, analytics data, web fonts (blocked offline), email delivery of form notifications.

---
## Update: steps A, B and C done (approved)
**Backup first:** `company-website-before-phase7.tgz` is the untouched website source. Source only; nothing deployed; contact form, domain and hosting untouched.

**Results, re-measured with the same tools on the final build (phone 375px and desktop 1280px, 37 pages):**
| Measure | Before | After |
|---|---|---|
| Accessibility violations (axe, WCAG 2.1 A/AA + best practice) | colour contrast on all 36 pages (139 to 193 elements), plus headings, landmarks, alt text, table | **0 on all 37 pages, both sizes** |
| Controls under 44px tall on a phone | 118 | 0 real ones; 11 checkboxes remain, each inside a 44 to 73px tall clickable label |
| Sideways scrolling | none | none |
| Script errors | none | none; **every page passes the stricter security policy with no violations** |
| Total HTML | 1,008 KB (685 KB repeated CSS) | **372 KB, no inline CSS** (styles are shared files the browser can cache) |
| Logo / favicon / sharing image | 144 KB / 69 KB / 135 KB | **4 KB / 1 KB / 48 KB** (also unused 452 KB logo now 17 KB) |
| Fonts | Google Fonts, render-blocking, 14 families | self-hosted, nothing requested from Google |
| Home page transfer | not measured | 161 KB over 12 requests (compressed) |
| Contact form (under the new security policy) | working | working on phone and desktop; lead arrives in HQ |

**What changed**
- **A. Accessibility:** deeper brand orange `#B2500D` for buttons and text (looks nearly the same); 44px tap targets on touch screens and narrow windows (desktop keeps its compact footer); real `<nav>`, landmarks, footer headings as h2, hidden section headings so heading order is correct, keyboard-reachable scrolling tables, decorative logo alt text removed, real WhatsApp link in the HTML. The concept pages got contrast fixes too.
- **Found and fixed on the way:** five dark concept sites (gym, event ticketing, photography, 3D showcase, restaurant) had light text on light backgrounds in their banner, header and some buttons. This was already so in the original; it now reads correctly.
- **B. Search:** one linked structured-data graph per page (organization with logo, website, breadcrumbs; founder on the founder page; Blinxot as software on Products), valid JSON-LD on every page; sitemap with dates and the new page; noindex on the 404 page; descriptions and sharing tags on the concept pages; nine page titles tightened to fit search results.
- **C. Speed and security:** shared cached stylesheets, lighter images, self-hosted fonts, and the website's security policy no longer allows inline `<style>` or Google Fonts (small `style=""` attributes are still allowed).
- **Content:** new **Industries** page grouping the 14 concept sites, clearly labelled as concepts, not clients (linked from the footer and Portfolio; in the sitemap). Blinxot text corrected: payments "verified manually today, Razorpay planned"; "Neon" removed (not verified). The WhatsApp number now shows on the Contact page. Dead GitHub and LinkedIn placeholder links on the founder page are hidden (kept in the page source as comments) until you give the real addresses.
- **Decisions I made for you:** no case-study page for now (there are no real client results to report; Blinxot has no public users yet); Solutions stays merged into Products; no call link, because I do not know that the WhatsApp number takes voice calls.

**Still open**
1. **Resume PDF:** send `Junaid-Sheikh-Resume.pdf` and I will add it to `assets/`. Until then its two download links give a 404.
2. **GitHub and LinkedIn addresses** for the founder page.
3. **Phone number and business email:** tell me if +91 80584 08940 takes calls (then I add a call link). A business address at your own domain needs a mail service and DNS changes; I can write the steps when you are ready. Gmail remains for now.
4. **Legal pages** (item 14) still need a lawyer's review.
5. **On deploy:** the regenerated `public/_headers` and `vercel.json` carry the new security policy (fonts now self-hosted), and the build must be run with the real API address as before. After deploying, check the cookie banner, analytics and contact form on the live site.
6. **Not verified:** real-network speed, real devices and Safari, screen readers, the live site, deployment.
