"""Browser checks for the Lead Manager screens at phone and desktop sizes. Run through run-lm-browser.sh."""
import json, sys, urllib.request
from playwright.sync_api import sync_playwright

ADMIN, PORTAL, API = 'http://localhost:4182', 'http://localhost:4183', 'http://localhost:4000'
results, problems = [], []
def check(name, ok, detail=''):
    results.append((name, ok, detail)); print(('PASS ' if ok else 'FAIL ') + name + (f' -- {detail}' if detail and not ok else ''))

def post_json(url, body, headers):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={'Content-Type': 'application/json', **headers}, method='POST')
    try:
        with urllib.request.urlopen(req) as r: return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b'{}')

def overflow(page): return page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
def small_targets(page):
    return page.evaluate('''() => [...document.querySelectorAll('button, select, input:not([type=checkbox]):not([type=hidden]), textarea, nav a, a.btn')]
      .filter(e => e.offsetParent !== null).map(e => ({t: e.tagName + ':' + (e.getAttribute('aria-label') || e.name || e.id || e.textContent.trim().slice(0,20)), h: Math.round(e.getBoundingClientRect().height)}))
      .filter(x => x.h < 44)''')
def login(page, base, email):
    page.goto(base + '/login'); page.fill('#email', email); page.fill('#password', 'CorrectHorse42!'); page.click('button:has-text("Sign in")'); page.wait_for_selector('header', timeout=10000)

with sync_playwright() as p:
    browser = p.chromium.launch()
    def new(width, height):
        ctx = browser.new_context(viewport={'width': width, 'height': height}, has_touch=width < 600)
        pg = ctx.new_page()
        pg.on('console', lambda m: problems.append(f'console {m.type}: {m.text}') if m.type == 'error' else None)
        pg.on('pageerror', lambda e: problems.append(f'pageerror: {e}'))
        pg.on('requestfailed', lambda r: problems.append(f'requestfailed: {r.url} {r.failure}'))
        return ctx, pg

    for label, (w, h) in {'phone 375': (375, 812), 'desktop 1280': (1280, 800)}.items():
        # ---------- Central Admin ----------
        ctx, pg = new(w, h); pg.on('dialog', lambda d: d.accept()); login(pg, ADMIN, 'founder@example.com')
        pg.goto(ADMIN + '/lead-manager'); pg.wait_for_selector('text=Acme Traders')
        check(f'[{label}] admin: workspace list shows both clients', pg.locator('text=Globex Retail').count() > 0)
        check(f'[{label}] admin: list has no sideways scroll', overflow(pg) <= 0, str(overflow(pg)))
        check(f'[{label}] admin: tap targets 44px+ (list)', not small_targets(pg), str(small_targets(pg)))
        pg.locator('a:has-text("Acme Traders")').first.click(); pg.wait_for_selector('text=Connection keys')
        pg.fill('#label', 'Main website'); pg.select_option('#scope', 'leads:create'); pg.click('button:has-text("Create key")')
        pg.wait_for_selector('[data-testid=new-key]'); key = pg.inner_text('[data-testid=new-key]').strip()
        check(f'[{label}] admin: new key shown once with jdlm_ prefix', key.startswith('jdlm_'), key[:12])
        status, body = post_json(API + '/api/lm/intake', {'name': f'Browser Lead {w}', 'email': f'lead{w}@example.com', 'message': 'Hello from the test'}, {'Authorization': f'Bearer {key}'})
        check(f'[{label}] intake with the new key accepted', status == 201, f'{status} {body}')
        pg.reload(); pg.wait_for_selector('text=Connection keys')
        check(f'[{label}] admin: key not visible after reload', key not in pg.content())
        check(f'[{label}] admin: lead appears in workspace', pg.locator(f'text=Browser Lead {w}').count() > 0)
        check(f'[{label}] admin: detail page has no sideways scroll', overflow(pg) <= 0, str(overflow(pg)))
        check(f'[{label}] admin: tap targets 44px+ (detail)', not small_targets(pg), str(small_targets(pg)))
        # notification emails + webhook (admin)
        notify = f'alerts{w}@acme.test'; pg.fill('#notify', notify); pg.click('button:has-text("Save emails")'); pg.wait_for_selector('text=Notification emails saved.')
        pg.fill('#url', 'https://hooks.example.com/leads'); pg.click('button:has-text("Add webhook")'); pg.wait_for_selector('[data-testid=new-secret]')
        secret = pg.inner_text('[data-testid=new-secret]').strip()
        check(f'[{label}] admin: webhook signing secret shown once', secret.startswith('whsec_'), secret[:8])
        pg.click('button:has-text("Send test")'); pg.wait_for_selector('text=Test: delivered')
        check(f'[{label}] admin: webhook test delivered', True)
        pg.reload(); pg.wait_for_selector('text=Webhooks'); check(f'[{label}] admin: webhook secret not visible after reload', secret not in pg.content())
        check(f'[{label}] admin: notify emails remembered', pg.input_value('#notify') == notify)
        check(f'[{label}] admin: no sideways scroll with webhooks', overflow(pg) <= 0, str(overflow(pg)))
        check(f'[{label}] admin: tap targets 44px+ (webhooks)', not small_targets(pg), str(small_targets(pg)))
        pg.click('button:has-text("Turn off")'); pg.wait_for_selector('text=Off')
        pg.click('button:has-text("Delete")'); pg.wait_for_selector('text=No webhooks yet.')
        pg.locator('button:has-text("Regenerate")').first.click(); pg.wait_for_selector('[data-testid=new-key]')
        key2 = pg.inner_text('[data-testid=new-key]').strip()
        old = post_json(API + '/api/lm/intake', {'name': 'Old key', 'email': 'old@example.com'}, {'Authorization': f'Bearer {key}'})[0]
        check(f'[{label}] admin: regenerate kills the old key', old == 401 and key2 != key, str(old))
        pg.screenshot(path=f'/tmp/lm-admin-{w}.png', full_page=True); ctx.close()

        # ---------- Client portal ----------
        ctx, pg = new(w, h); login(pg, PORTAL, 'owner@acme.test')
        pg.goto(PORTAL + '/leads'); pg.wait_for_selector('h1:has-text("Leads")')
        check(f'[{label}] portal: leads page loads with stats', pg.locator('text=Total leads').count() > 0)
        pg.wait_for_selector(f'text=Browser Lead {w}')
        check(f'[{label}] portal: sees own lead, not another client\'s', pg.locator('text=Globex').count() == 0)
        check(f'[{label}] portal: no sideways scroll (list)', overflow(pg) <= 0, str(overflow(pg)))
        check(f'[{label}] portal: tap targets 44px+ (list)', not small_targets(pg), str(small_targets(pg)))
        pg.fill('#q', 'nomatch-xyz'); pg.wait_for_selector('text=No leads match'); pg.fill('#q', '')
        pg.locator(f'a:has-text("Browser Lead {w}")').first.click(); pg.wait_for_selector('h2:has-text("Manage")')
        pg.select_option('#stageId', label='Contacted'); pg.wait_for_selector('text=Saved.')
        pg.fill('textarea[name=body]', 'Called the customer'); pg.click('button:has-text("Add note")'); pg.wait_for_selector('text=Called the customer')
        check(f'[{label}] portal: stage change and note saved with history', pg.locator('text=Moved to Contacted').count() > 0)
        check(f'[{label}] portal: no sideways scroll (detail)', overflow(pg) <= 0, str(overflow(pg)))
        check(f'[{label}] portal: tap targets 44px+ (detail)', not small_targets(pg), str(small_targets(pg)))
        pg.goto(PORTAL + '/leads/connection'); pg.wait_for_selector('h1:has-text("Website connection")')
        check(f'[{label}] portal: connection page never shows a key', 'jdlm_' + key[5:15] + '_' not in pg.content() and key2 not in pg.content())
        check(f'[{label}] portal: connection page shows alert email', pg.locator(f'text=alerts{w}@acme.test').count() > 0)
        check(f'[{label}] portal: connection page no sideways scroll', overflow(pg) <= 0, str(overflow(pg)))
        pg.goto(PORTAL + '/'); pg.wait_for_selector('main h1', timeout=10000)
        nav = 'nav[aria-label="Main"]' if w >= 768 else 'nav[aria-label="Main mobile"]'
        check(f'[{label}] portal: Leads tab visible in navigation', pg.locator(f'{nav} a:has-text("Leads")').is_visible())
        pg.locator(f'{nav} a:has-text("Leads")').click(); pg.wait_for_selector('h1:has-text("Leads")')
        pg.screenshot(path=f'/tmp/lm-portal-{w}.png', full_page=True); ctx.close()


    # ---------- agency lead conversion (Central Admin) ----------
    for label, (w, h) in {'phone 375': (375, 812), 'desktop 1280': (1280, 800)}.items():
        tag = str(w)
        for n, email in ((1, f'conv{tag}@shah.example'), (2, f'conv{tag}@shah.example')):
            st, _ = post_json(API + '/api/leads', {'name': f'Ravi Shah {tag}-{n}', 'email': email, 'service': 'Landing page', 'message': 'Need a landing page please', 'consent': True, 'source': 'home'}, {})
            check(f'[{label}] public form lead {n} accepted', st == 201, str(st))
        ctx, pg = new(w, h); login(pg, ADMIN, 'founder@example.com')
        pg.goto(ADMIN + '/leads'); pg.locator(f'a:has-text("Ravi Shah {tag}-1")').first.click(); pg.wait_for_selector('button:has-text("Convert to client")')
        pg.click('button:has-text("Convert to client")'); pg.wait_for_selector('[role=group][aria-label="Convert to client"]')
        pg.check('text=Also create a first project'); pg.fill('#pname', f'Landing page {tag}')
        check(f'[{label}] convert panel: no sideways scroll', overflow(pg) <= 0, str(overflow(pg)))
        check(f'[{label}] convert panel: tap targets 44px+', not small_targets(pg), str(small_targets(pg)))
        pg.click('[role=group] button:has-text("Convert")'); pg.wait_for_url('**/projects/*'); pg.wait_for_selector(f'text=Landing page {tag}')
        check(f'[{label}] convert: first project created and opened', True)
        pg.goto(ADMIN + '/clients'); pg.wait_for_selector(f'text=Ravi Shah {tag}-1'); first_client = pg.locator(f'a:has-text("Ravi Shah {tag}-1")').first.get_attribute('href')
        pg.goto(ADMIN + '/leads'); pg.locator(f'a:has-text("Ravi Shah {tag}-2")').first.click(); pg.wait_for_selector('button:has-text("Convert to client")')
        pg.click('button:has-text("Convert to client")'); pg.click('[role=group] button:has-text("Convert")')
        pg.wait_for_selector('text=A similar client already exists')
        check(f'[{label}] convert: look-alike client is flagged before creating a duplicate', pg.locator('text=Use this client').count() == 1)
        check(f'[{label}] convert duplicates: no sideways scroll', overflow(pg) <= 0, str(overflow(pg)))
        check(f'[{label}] convert duplicates: tap targets 44px+', not small_targets(pg), str(small_targets(pg)))
        pg.click('button:has-text("Use this client")'); pg.wait_for_url('**/clients/*')
        check(f'[{label}] convert: second lead linked to the same client', pg.url.endswith(first_client), f'{pg.url} vs {first_client}')
        ctx.close()


    # ---------- reports and exports ----------
    for label, (w, h) in {'phone 375': (375, 812), 'desktop 1280': (1280, 800)}.items():
        ctx, pg = new(w, h); pg.on('dialog', lambda d: d.accept()); login(pg, ADMIN, 'founder@example.com')
        pg.goto(ADMIN + '/lead-manager/reports'); pg.wait_for_selector('[aria-label="Summary"]')
        check(f'[{label}] admin report: summary shows leads', pg.locator('[aria-label="Summary"] >> text="New leads"').count() == 1)
        check(f'[{label}] admin report: all-workspaces table lists clients', pg.locator('text=By client workspace').count() == 1 and pg.locator('a:has-text("Acme Traders")').count() > 0)
        pg.select_option('#rws', label='Acme Traders'); pg.wait_for_selector('h2:has-text("By stage")'); pg.wait_for_selector('[aria-label="Summary"]')
        check(f'[{label}] admin report: no sideways scroll', overflow(pg) <= 0, str(overflow(pg)))
        check(f'[{label}] admin report: tap targets 44px+', not small_targets(pg), str(small_targets(pg)))
        pg.screenshot(path=f'/tmp/lm-report-{w}.png', full_page=True)
        pg.goto(ADMIN + '/lead-manager'); pg.locator('a:has-text("Acme Traders")').first.click(); pg.wait_for_selector('text=Download leads (CSV)')
        pg.click('button:has-text("Request export")'); pg.wait_for_selector('text=Ready:')
        with pg.expect_download() as dl: pg.click('button:has-text("Download")')
        text = open(dl.value.path(), encoding='utf-8-sig').read()
        check(f'[{label}] admin export: founder downloads a CSV with leads', text.startswith('Received (IST),Name,Email') and 'Browser Lead' in text, text[:80])
        pg.wait_for_selector('text=Downloaded'); check(f'[{label}] admin export: file cannot be downloaded twice (button gone)', pg.locator('button:has-text("Download")').count() == 0)
        check(f'[{label}] admin export: no sideways scroll', overflow(pg) <= 0, str(overflow(pg))); check(f'[{label}] admin export: tap targets 44px+', not small_targets(pg), str(small_targets(pg)))
        # client asks, founder approves, client downloads
        cctx, cp = new(w, h); login(cp, PORTAL, 'owner@acme.test'); cp.goto(PORTAL + '/leads/report'); cp.wait_for_selector('[aria-label="Summary"]')
        check(f'[{label}] portal report: client sees their numbers', cp.locator('[aria-label="Summary"] >> text="New leads"').count() == 1)
        check(f'[{label}] portal report: no sideways scroll', overflow(cp) <= 0, str(overflow(cp))); check(f'[{label}] portal report: tap targets 44px+', not small_targets(cp), str(small_targets(cp)))
        cp.click('button:has-text("Request export")'); cp.wait_for_selector('text=Waiting for approval')
        check(f'[{label}] portal export: waits for approval, no download yet', cp.locator('button:has-text("Download")').count() == 0)
        pend = ctx.request.get(API + '/api/admin/group/approvals', headers={'Origin': ADMIN}).json()['approvals']
        aid = [a for a in pend if a['status'] == 'pending' and a['title'].startswith('Lead export: Acme')][0]['id']
        ok = ctx.request.patch(API + f'/api/admin/group/approvals/{aid}/decision', data={'decision': 'approved'}, headers={'Origin': ADMIN}).status
        check(f'[{label}] founder approves the export', ok == 200, str(ok))
        cp.reload(); cp.wait_for_selector('button:has-text("Download")')
        with cp.expect_download() as dl2: cp.click('button:has-text("Download")')
        text2 = open(dl2.value.path(), encoding='utf-8-sig').read()
        check(f'[{label}] portal export: client downloads only their own leads', 'Browser Lead' in text2 and 'Globex' not in text2, text2[:80])
        cp.wait_for_selector('text=Downloaded'); check(f'[{label}] portal export: single use', cp.locator('button:has-text("Download")').count() == 0)
        cctx.close(); ctx.close()

    # ---------- isolation in the browser ----------
    ctx, pg = new(375, 812); login(pg, PORTAL, 'owner@globex.test'); pg.goto(PORTAL + '/leads'); pg.wait_for_selector('h1:has-text("Leads")'); pg.wait_for_timeout(500)
    check('isolation: second client sees none of the first client\'s leads', pg.locator('text=Browser Lead').count() == 0)
    ctx.close()
    # staff cannot sign into the portal, clients cannot sign into admin
    ctx, pg = new(375, 812); pg.goto(ADMIN + '/login'); pg.fill('#email', 'owner@acme.test'); pg.fill('#password', 'CorrectHorse42!'); pg.click('button:has-text("Sign in")'); pg.wait_for_selector('[role=alert]')
    check('a client account cannot use the admin sign-in', 'JD Web Studios team' in pg.inner_text('[role=alert]')); ctx.close()
    browser.close()

# Ignore the expected 401 console line from the deliberately rejected old key; report anything else.
unexpected = [x for x in problems if '401' not in x and 'Failed to load resource' not in x and 'fonts.googleapis.com' not in x]  # web fonts cannot load in an offline test machine
check('no unexpected browser errors', not unexpected, '; '.join(unexpected[:5]))
failed = [r for r in results if not r[1]]
print(f'\n{len(results) - len(failed)} passed, {len(failed)} failed'); sys.exit(1 if failed else 0)
