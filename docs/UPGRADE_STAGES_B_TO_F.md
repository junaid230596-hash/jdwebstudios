# Upgrade stages B to F: what changed and how to deploy it

Written for JD Web Studios. All changes are additive: no existing table, route or setting was removed or renamed.

## What was added

| Stage | Change | Migration |
|---|---|---|
| B | Two-factor sign-in (authenticator app and recovery codes) | 018 |
| B | Lockout counted per email and address; reset links usable once | none |
| B | Gmail or Resend email sending; Forgot password button | none |
| B | Company details and payment terms applied to invoices and proposals, frozen when issued | 019 |
| C | Search (Ctrl+K), alerts, quick actions, 6 month money trend | none |
| D | One department list (Departments page); old records kept and linked | 020 |
| D | Monthly department budgets and goals | 021 |
| D | Task board, calendar and comments | 022 |
| D | Project budgets and leave requests | 023 |
| D | Client overview and contracts | 024 |
| D | Cash-flow report | none |
| D | People page: monthly reviews and HR documents | 025 |
| E | Support analytics and help articles (draft until published) | 026 |
| E | Testimonials (one per client, approved before they show on the website) | 027 |
| F | AI access keys, event feed, proposals, request log | 028 |
| X3 | Foreign-currency invoices (USD, EUR, GBP, AED) converted to rupees at a rate you enter | 038 |
| X2 | Files attached to tasks | 037 |
| X1 | Report CSV export, fonts, structured data, add/remove cards on existing service pages, preview site, Google Analytics and Search Console figures | none |
| W8 | Logo, favicon, brand colours, default sharing image, cookie notice; About team and milestones; testimonial manager (edit, rating, order, feature, archive); wording of the existing service pages and portfolio cards | 036 |
| W7 | Home page editor: banner text and buttons, section headings, show/hide/reorder sections, closing call to action | 035 |
| W6 | Search settings for existing pages: title, description, canonical, sharing image, sitemap status | 034 |
| W5 | Optional image library (off by default) | 033 |
| W4 | Services and portfolio projects with their own pages, cards, case studies and search fields | 032 |
| W3 | Contact and About page text, phone, hours, map link and social links | 031 |
| W2 | Blog: posts with drafts, preview, publish, schedule, unpublish, archive, categories, tags, SEO fields | 030 |
| W1 | Website editor: menu, footer, contact details, banner, redirects, with drafts, history, restore and publish | 029 |

## Website publishing (part 1)

JD Central stores the content; the website is rebuilt from it. Publishing records a new version and asks Vercel to rebuild (1 to 2 minutes). Only the standard JD Web Studios pages change: the 404 page and the 12 demo sites keep their own header and footer.

1. Deploy the API first (the website build reads `/api/public/site-content`).
2. In Vercel, create a Deploy Hook for the website project and set it as `SITE_DEPLOY_HOOK_URL` on the API host.
3. Keep `VITE_API_URL` set on the website project. If JD Central cannot be reached during a build, the build stops and the live site keeps its last good version. Set `SITE_CONTENT_OPTIONAL=1` to build without it.
4. Nothing changes on the live site until something is published. Publishing the footer unifies the footer description (the current pages use two wordings), and adds Industries to the menu on the Portfolio page, which lacked it.
5. Redirects are written as instant page redirects (not server 301s). They are skipped for any address that is an existing page.

## Final additions

- **Report export**: the Reports page has a Download CSV button (cells that could run as spreadsheet formulas are neutralised).
- **Fonts and structured data** (Website page, Contact details card): choose heading and body fonts from fonts already on the site (no external font service), and edit the business description, phone and profile links in the data search engines read. Email, logo and sharing image come from the other settings.
- **Existing service pages**: cards can now be added, removed and reordered (1 to 9). Alt text: all 44 images in the existing page files are decorative (empty alt on purpose), so there is nothing to edit there; images added through the blog, services, projects, team and testimonials have their own alt text.
- **Preview site**: create a second Vercel project from the same repository, set `SITE_PREVIEW_TOKEN` (a long random secret, 24+ characters, the same value on the API host and the preview project), `VITE_API_URL`, and create a deploy hook for it. On the API host set `SITE_PREVIEW_TOKEN`, `SITE_PREVIEW_DEPLOY_HOOK_URL` and `SITE_PREVIEW_URL`. The editors then show **Update preview** and **Open preview site**. The preview site shows drafts, is marked noindex on every page, and never changes the live site.
- **Google Analytics and Search Console**: create a Google service account, add its email as a viewer on your GA4 property and in Search Console, then set `GOOGLE_SERVICE_ACCOUNT_JSON` (the key file's contents), `GA4_PROPERTY_ID` and `SEARCH_CONSOLE_SITE` (for example `sc-domain:jdwebstudios.com`) on the API host. Website analytics then shows visitors, page views, popular pages, blog views and top searches. Read-only access. This part could only be tested with simulated Google replies.
- **Task attachments**: attach PDF, image, Office or text files (5 MB each) to a task; they share the Documents storage cap. People who can read tasks can download them.
- **Foreign-currency invoices**: choose USD, EUR, GBP or AED on an invoice and type the exchange rate (rupees per 1 unit). Prices are entered in that currency and converted to rupees line by line at that rate; the original amounts are kept and shown on the invoice. Everything else (reports, balances, payments, dashboards) stays in rupees, so no existing total changes. Record payments in rupees as received; any difference from the converted amount stays as the balance. The rate is fixed once the invoice is issued. There is no automatic rate lookup.

## Branding, cookie notice, About extras, existing pages, testimonials

- **Branding** (Website page, Contact details card): logo, favicon, default sharing image, and two brand colours. Colours must be dark enough for the white button text (checked when saving). They apply to the standard pages (a small `styles/brand.css` is generated), not to the concept and demo sites. An empty field keeps the current look.
- **Cookie notice**: its wording and Privacy Policy page; put `{privacy}` where the link should go. The accept and decline buttons and the analytics consent behaviour are not changed.
- **About page**: optional Team and Milestones sections, shown only when there is something in them.
- **Existing pages** (new page): edit the wording of the 4 existing service pages (not the number or order of cards) and the 15 portfolio cards, or hide a portfolio card. Matched by name; with unchanged content the generated pages are identical to the current ones.
- **Testimonials**: edit wording, add a star rating, logo or photo, set the order, feature some for the home page (if none are featured, all approved ones show), and archive. Submission and approval dates are recorded.
- Pages or cards not recognised (for example if a page file is later restructured) are left as they are.

## Website analytics

The Website analytics page shows what JD Central can count itself: enquiries from the contact form and other sources in the last 30 days, 90 days or 12 months, by week, by service asked about and by source, how many became clients or were marked won, and counts of live blog posts, services, projects and testimonials. Visitor numbers, popular pages, blog views and search performance are not available until Google Analytics or Search Console is connected, and the page says so instead of showing estimates.

## Home page

Edit the top banner (label, heading, introduction, two buttons), each section's label and heading, the closing call to action, and show, hide or reorder the 12 sections below the banner (the banner always stays first). With the default content the generated page matches the current page. Sections are recognised by their content; if the home page file is changed so they are no longer recognised, the editor's changes are skipped and the page is left as it is (a warning appears in the build log). The sections' inner content (cards, prices, trust badges) is not editable here yet. Testimonials show all approved ones (up to 12) in the testimonials section.

## Search settings

The Search settings page edits the title, description, canonical link and sharing image of the website's existing pages (36 page files), with a search preview, drafts, history and publish like the other website content. Empty fields keep the page's current value. Canonical links must be on your own domain. Robots instructions and the sitemap are deliberately not editable: concept and demo pages stay hidden from search, and every page in the sitemap stays open to search. New blog posts, services and case studies are added to the sitemap automatically. The page list and sitemap status come from `apps/api/src/admin/seo-pages.ts`, generated from the website's pages: regenerate it when pages are added or removed.

## Image library (optional)

Off unless `MEDIA_LIBRARY_ENABLED=1` is set on the API host. When off, everything else works exactly as before and image links (https, or files under `assets/`) still work. When on, the Images page stores PNG, JPEG, GIF and WebP images in the database (1 MB each, 60 MB in total; SVG is refused). A file's real type is checked from its contents. Pickers appear in the blog and project forms. Images that published content uses are copied into the site at `/media/` when it is rebuilt; if switched off later, published pages keep working. Replacing a file keeps its address. An image in use cannot be deleted. A separate image storage service can be added later as another option.

## Services and portfolio (website part 3b)

Add services (page `service-<address>.html`, plus a card on the Services page) and portfolio projects (a card on the Portfolio page, and an optional case study page `portfolio-<address>.html`). They use the same draft, publish and unpublish steps as the blog, a published item keeps its address, and pages and cards are built at website build time and added to the sitemap. The 4 existing service pages and the existing portfolio cards stay as page files and are not listed in JD Central. To link a new service from the menu, add it under Website, Main menu. Images are an https link or a file under `assets/`.

## Contact and About pages (website part 3)

Edit them on the Website page. With the default content the generated pages match the current ones. Email, WhatsApp and address come from "Contact details"; phone, hours, map link and social links are optional and appear only when filled in. The contact form fields and the map embed are not editable (the site's security policy blocks embedded maps, so a map link is used). The structured data in each page's head (used by search engines) is not changed by these edits.

## Blog (website part 2)

Write posts in Markdown on the Blog page (toolbar, live preview). Publishing makes a page `blog-<address>.html`, adds a card to the blog list and adds the address to the sitemap, all at website build time. The four original articles stay as page files and keep their addresses; a new post can never replace an existing page.

- Edits to a live post stay private until you publish again, and a live post's address cannot be changed.
- Scheduled posts go live from a timer in the API (checked every minute). On a host that sleeps the API, the post may go live late. Publishing the next post, or opening the Blog page, also catches up.
- Writing assistant: uses the Anthropic key saved under AI providers (enabled, with a default model). It returns text only; a post that used it needs a confirmation tick before it can be published. Limited to 20 requests per person per hour. Each request costs money on your Anthropic account; JD Central does not track usage.
- Text is cleaned on the server: scripts, event handlers and unsafe links are removed.
- Images are an https link, a file already under `assets/`, or (if turned on) an image from the optional image library.
- Not built: rich-text (WYSIWYG) editing, author profiles, importing the four older articles.

## Settings

| Setting | Needed for |
|---|---|
| `LM_ENCRYPTION_KEY` (64 hex characters, keep a copy) | Two-factor sign-in, Lead Manager |
| `RESEND_API_KEY` and `MAIL_FROM` | Email through Resend (works on any host) |
| `SMTP_USER` and `SMTP_PASS` (Google App Password) | Email through Gmail (needs a host that allows SMTP ports) |

## Deployment order

1. Back up the database and download the backup.
2. Restore that backup into a separate test database and check it opens.
3. Run migrations 018 to 028 on the test copy, then check the Departments page, an old invoice and Settings.
4. Set the new settings above on the API host.
5. Run `npm run migrate:prod` against the live database.
6. Deploy the API, then JD Central, the client portal and the website.
7. Sign in, turn on two-factor, save the recovery codes, and send yourself a password reset.
8. Check `/api/health` and `/api/health/db`.

## Rolling back

Migrations only add. To go back, redeploy the previous version of the code and leave the database as it is: older code ignores the new tables and columns. Restore the backup only if data was damaged.

## Before issuing invoices

Fill in Settings (legal name, address, invoice note, payment terms). Details are frozen into each invoice when it is issued.

## Known limits

- Amounts in reports are in rupees. Foreign-currency invoices are converted at a typed rate; there is no automatic exchange rate and no foreign-exchange gain or loss accounting.
- Documents and task attachments are held in the database (250 MB cap).
- Expenses are not linked to projects, so project budgets compare against invoices.
- Not built: a one-click full-site preview without the second Vercel project, automatic exchange rates, and foreign-exchange gain or loss accounting.
- Pending Lead Manager emails older than 7 days are not sent; newer ones send once email is configured.
- Not tested with a real browser, phone, real email service or the live Neon database.
