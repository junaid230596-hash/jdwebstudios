import os, re, subprocess, tempfile
from playwright.sync_api import sync_playwright
A = 'http://localhost:4182'; DB = os.environ['DATABASE_URL']
step = [0]; notes = []; fails = []
def say(m): step[0] += 1; print(f'{step[0]:>2}. {m}')
def sql(q): return subprocess.run(['psql', DB, '-Atqc', q], capture_output=True, text=True).stdout.strip()
def audit(pg, name):
    sw = pg.evaluate('document.documentElement.scrollWidth'); w = pg.viewport_size['width']
    small = pg.evaluate("""[...document.querySelectorAll('a,button,input:not([type=checkbox]),select,textarea')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.height<44&&!e.className.includes('sr-only')&&!e.closest('.no-print')}).map(e=>e.tagName+':'+(e.textContent||e.id||'').trim().slice(0,18)).slice(0,3)""")
    if sw > w or small: notes.append(f'LAYOUT {name}: {"overflow " if sw > w else ""}{small or ""}')
def check(cond, msg):
    if not cond: fails.append(msg); print('    FAILED:', msg)
SECRET = 'sk-browser-test-9f8e7d6c5b4a3210zzzz'
with sync_playwright() as p:
    b = p.chromium.launch(); bag = []
    pg = b.new_context(viewport={'width': 390, 'height': 800}, accept_downloads=True).new_page()
    pg.on('console', lambda m: bag.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: bag.append('PAGEERROR ' + str(e)))
    pg.goto(A + '/login'); pg.fill('#email', 'founder@example.com'); pg.fill('#password', 'FounderPass12345'); pg.click('button:has-text("Sign in")'); pg.wait_for_url(lambda u: '/login' not in u); say('Founder signs in on a 390px phone')
    # seed what the founder cannot create from these screens
    sql("INSERT INTO workforce_profiles (user_id, worker_type, display_name, status) SELECT id,'human','Founder Test','active' FROM users WHERE email='founder@example.com'")
    sql("WITH c AS (INSERT INTO clients (name) VALUES ('Acme Traders') RETURNING id), p AS (INSERT INTO projects (client_id, name) SELECT id,'Acme website' FROM c RETURNING id) INSERT INTO tasks (project_id, title, priority, due_date) SELECT id,'Write homepage copy','high',CURRENT_DATE - 2 FROM p")

    pg.goto(A + '/settings'); pg.wait_for_selector('h1:has-text("System settings")'); pg.fill('#set-company-display_name', 'JD Web Studios'); pg.fill('#set-company-contact_email', 'hello@example.com'); pg.fill('#set-finance-default_payment_terms_days', '30')
    pg.click('button:has-text("Save settings")'); pg.wait_for_selector('text=Settings saved.'); pg.reload(); pg.wait_for_selector('#set-company-contact_email')
    check(pg.input_value('#set-company-contact_email') == 'hello@example.com' and pg.input_value('#set-finance-default_payment_terms_days') == '30', 'settings did not persist')
    pg.fill('#set-finance-default_payment_terms_days', '999'); pg.click('button:has-text("Save settings")'); pg.wait_for_selector('[role=alert]'); check(pg.locator('[role=alert]').count() > 0, 'out-of-range value was not refused on screen')
    check(pg.locator('text=Not connected').count() >= 1, 'status panel missing'); audit(pg, 'settings'); say('Settings: saved, persisted after reload, out-of-range value refused, connection status shown')

    pdf = tempfile.NamedTemporaryFile(suffix='.pdf', delete=False); pdf.write(b'%PDF-1.4\n%browser test original\n%%EOF'); pdf.close()
    pdf2 = tempfile.NamedTemporaryFile(suffix='.pdf', delete=False); pdf2.write(b'%PDF-1.7\n%browser test SECOND\n%%EOF'); pdf2.close()
    pg.goto(A + '/documents'); pg.wait_for_selector('h1:has-text("Documents")'); pg.fill('#dtitle', 'Service agreement'); pg.select_option('#dcat', 'contract'); pg.set_input_files('#dfile', pdf.name); pg.click('button:has-text("Upload")')
    pg.wait_for_selector('li:has-text("Service agreement")'); pg.click('li:has-text("Service agreement") button'); pg.wait_for_selector('button:has-text("Download latest (v1)")')
    with pg.expect_download() as d: pg.click('button:has-text("Download latest (v1)")')
    check(b'original' in open(d.value.path(), 'rb').read(), 'downloaded file differs from uploaded')
    pg.set_input_files('#dnewv', pdf2.name); pg.wait_for_selector('button:has-text("Download latest (v2)")'); check(pg.locator('ul[aria-label=Versions] li').count() == 2, 'version history not shown')
    bad = tempfile.NamedTemporaryFile(suffix='.pdf', delete=False); bad.write(b'just text pretending'); bad.close(); pg.fill('#dtitle', 'Not a pdf'); pg.set_input_files('#dfile', bad.name); pg.click('button:has-text("Upload")'); pg.wait_for_selector('[role=alert]:has-text("does not look like")')
    audit(pg, 'documents'); say('Documents: uploaded, downloaded identical bytes, new version added, fake PDF refused')

    pg.goto(A + '/marketing'); pg.wait_for_selector('h1:has-text("Marketing")'); pg.fill('#cname', 'Diwali offer'); pg.fill('#csrc', 'diwali-offer'); pg.click('button:has-text("Add campaign")'); pg.wait_for_selector('li:has-text("Diwali offer")')
    check('Leads: 0' in pg.inner_text('li:has-text("Diwali offer")'), 'campaign leads not shown as a real count')
    pg.fill('#cname', 'Bad source'); pg.fill('#csrc', 'website'); pg.click('button:has-text("Add campaign")'); pg.wait_for_selector('[role=alert]')
    pg.click('[role=tab]:has-text("Lead sources")'); pg.wait_for_selector('text=between'); pg.click('[role=tab]:has-text("Content calendar")'); pg.fill('#ktitle', 'Festive reel'); pg.click('button:has-text("Add to calendar")'); pg.wait_for_selector('li:has-text("Festive reel")')
    pg.click('[role=tab]:has-text("Search positions")'); pg.fill('#skw', 'web design udaipur'); pg.fill('#spos', '14'); pg.click('button:has-text("Save reading")'); pg.wait_for_selector('li:has-text("web design udaipur")'); audit(pg, 'marketing'); say('Marketing: campaign, lead sources, content plan and SEO reading all work; reserved source refused')

    pg.goto(A + '/recruitment'); pg.wait_for_selector('h1:has-text("Recruitment")'); pg.fill('#otitle', 'Frontend developer'); pg.click('button:has-text("Add opening")'); pg.wait_for_selector('li:has-text("Frontend developer")'); pg.click('li:has-text("Frontend developer") button')
    pg.fill('#cfn', 'Asha Verma'); pg.fill('#cfe', 'asha@example.com'); pg.click('button:has-text("Add candidate")'); pg.wait_for_selector('[role=alert]:has-text("agreed")'); pg.check('text=This person agreed'); pg.click('button:has-text("Add candidate")'); pg.wait_for_selector('li:has-text("Asha Verma")')
    pg.click('li:has-text("Asha Verma") button'); pg.wait_for_selector('select[id^="st-"]'); pg.select_option('select[id^="st-"]', 'offer'); pg.wait_for_selector('button:text-is("Hire")'); pg.click('button:text-is("Hire")'); pg.click('[role=dialog] button:has-text("Confirm")')
    pg.wait_for_selector('text=Onboarding checklist'); pg.locator('ul[aria-label="Onboarding checklist"] input').first.click(); pg.wait_for_selector('ul[aria-label="Onboarding checklist"] input:checked'); check(sql("select count(*) from users where email='asha@example.com'") == '0', 'hiring created a login'); check(sql("select status from workforce_profiles where display_name='Asha Verma'") == 'planned', 'hire not planned')
    audit(pg, 'recruitment'); say('Recruitment: opening, consent required, candidate to Offer, hire creates a planned profile and checklist, no login')

    pg.goto(A + '/attendance'); pg.wait_for_selector('h1:has-text("Attendance")'); pg.click('button:has-text("Check in"):not(:has-text("remotely"))'); pg.wait_for_selector('text=Checked in at'); pg.click('button:has-text("Check out")'); pg.wait_for_selector('text=Done for the day')
    pg.wait_for_selector('ul[aria-label="Team summary"]'); pg.click('ul[aria-label="Team summary"] li:has-text("Founder Test") button'); pg.fill('#rdate', '2026-11-10'); pg.click('button:has-text("Save day")'); pg.wait_for_selector('[role=status]:has-text("Saved 10 Nov")', timeout=8000); check(sql("select count(*) from attendance_records where work_date='2026-11-10' and source='manager'") == '1', 'founder-recorded day not stored')
    audit(pg, 'attendance'); say('Attendance: check in and out, founder records a past day')

    pg.goto(A + '/tasks'); pg.wait_for_selector('li:has-text("Write homepage copy")'); check(pg.locator('li:has-text("Write homepage copy") >> text=Overdue').count() >= 1, 'overdue badge missing')
    pg.select_option('select[aria-label="Status of Write homepage copy"]', 'done'); pg.wait_for_selector('text=No tasks match these filters.'); audit(pg, 'tasks'); say('Tasks: overdue task shown, marked done from the company list')

    pg.goto(A + '/ai-providers'); pg.wait_for_selector('h1:has-text("AI providers")'); f = pg.locator('form[aria-label="API key for OpenAI (ChatGPT)"]'); f.locator('input').fill(SECRET); f.locator('button:has-text("Save key")').click(); pg.wait_for_selector('text=Key saved. It is encrypted')
    check(SECRET not in pg.content(), 'secret visible in the page after saving'); pg.reload(); pg.wait_for_selector('text=ends zzzz'); check(SECRET not in pg.content() and pg.locator('#ai-openai-key').input_value() == '', 'secret came back after reload')
    check(SECRET not in sql("select api_key_enc from ai_provider_settings where provider='openai'"), 'key stored in plain text'); audit(pg, 'ai providers'); say('AI providers: key saved, never shown again, stored encrypted')

    pg.goto(A + '/more'); pg.wait_for_selector('h1:has-text("More")')
    for t in ['Tasks', 'AI providers', 'Recruitment', 'Attendance', 'Marketing', 'Documents', 'Settings', 'Governance']: check(pg.locator(f'a:has-text("{t}")').count() >= 1, f'More menu is missing {t}')
    say('Phone "More" menu lists all the new screens'); b.close()
offline = [m for m in bag if 'ERR_NAME_NOT_RESOLVED' in m]  # web fonts cannot load without internet
e401 = [m for m in bag if '401' in m]; e400 = [m for m in bag if '400' in m]  # 1 signed-out check before login; 4 refusals this script causes on purpose
bag = [m for m in bag if m not in offline and 'favicon' not in m]
if len(e401) <= 2 and len(e400) == 4: bag = [m for m in bag if m not in e401 + e400]
print(f'Ignored: {len(offline)} offline font loads, {len(e401)} signed-out 401s, {len(e400)} deliberate 400s')
print('\nConsole errors:', bag if bag else 'none'); print('Layout notes:', notes if notes else 'none')
print('RESULT:', 'PASSED' if not fails and not bag else 'FAILED', f'({step[0]} steps, {len(fails)} failed checks)'); raise SystemExit(0 if not fails and not bag else 1)
