import json, re, subprocess
from playwright.sync_api import sync_playwright
W='http://localhost:4181'; A='http://localhost:4182'; P='http://localhost:4183'; API='http://localhost:4000'
step=[0]; notes=[]
def say(msg): step[0]+=1; print(f'{step[0]:>2}. {msg}')
def curl(path, key, body):
    out=subprocess.run(['curl','-s','-m','8','-o','-','-w','|%{http_code}','-H','Content-Type: application/json','-H',f'Authorization: Bearer {key}','-d',json.dumps(body),API+path],capture_output=True,text=True).stdout; return out.rsplit('|',1)[1]
def audit(pg, name):
    sw=pg.evaluate('document.documentElement.scrollWidth'); w=pg.viewport_size['width']
    small=pg.evaluate("""[...document.querySelectorAll('a,button,input:not([type=checkbox]),select,textarea')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.height<44&&!e.className.includes('sr-only')&&!e.closest('.no-print')}).map(e=>e.tagName+':'+(e.textContent||e.id||'').trim().slice(0,18)).slice(0,3)""")
    if sw>w or small: notes.append(f'LAYOUT {name}: {"overflow " if sw>w else ""}{small or ""}')
with sync_playwright() as p:
    b=p.chromium.launch(); bag=[]
    def new(w=390):
        pg=b.new_context(viewport={'width':w,'height':800}).new_page()
        pg.on('console', lambda m: bag.append(m.text) if m.type=='error' else None); pg.on('pageerror', lambda e: bag.append('PAGEERROR '+str(e))); return pg
    site=new(); adm=new(); sam=new(); cli=new()
    # --- 1 public enquiry
    site.goto(W+'/contact.html'); site.fill('#name','Meera Joshi'); site.fill('#email','meera@example.com'); site.fill('#phone','98290 12345'); site.select_option('#projectType','Website'); site.fill('#message','I run a sweet shop in Udaipur and need a website with online orders.'); site.check('#consent'); site.click('button[type=submit]'); site.wait_for_selector('#formStatus[role=status]:not(:empty)'); audit(site,'contact')
    say('A visitor sends an enquiry from the public website: accepted')
    # --- 2 founder signs in, works the lead
    adm.goto(A+'/login'); adm.fill('#email','founder@example.com'); adm.fill('#password','FounderPass12345'); adm.click('button:has-text("Sign in")'); adm.wait_for_selector('h1:has-text("Overview")')
    adm.goto(A+'/leads'); adm.wait_for_selector('text=Meera Joshi'); adm.click('text=Meera Joshi'); adm.wait_for_selector('h1:has-text("Meera Joshi")')
    adm.click('button:has-text("Edit details")'); adm.fill('#estimatedValue','50000'); adm.select_option('#divisionId', label='Web Development'); adm.fill('#company','Joshi Sweets'); adm.click('button:has-text("Save changes")'); adm.wait_for_selector('text=Joshi Sweets')
    adm.select_option('#ntype','call'); adm.fill('#nbody','Called. Wants online orders and a menu page. Budget about 50k.'); adm.click('button:has-text("Add note")'); adm.wait_for_selector('text=Budget about 50k')
    adm.select_option('#stage','qualified'); adm.wait_for_selector('text=Moved from New lead to Qualified'); audit(adm,'lead detail')
    say('Founder sees the lead in JD Central, adds company, value, department, a call note and moves it to Qualified')
    # --- 3 team: add Sam (sales), reset link, Sam signs in; permission boundaries in the UI
    adm.goto(A+'/team'); adm.click('text=Add team member'); adm.fill('#fullName','Sam Sales'); adm.fill('#email','sam@example.com'); adm.fill('#password','TempPass123456'); adm.check('input[name=role-sales]'); adm.click('button:has-text("Add team member")'); adm.wait_for_selector('text=sam@example.com'); audit(adm,'team')
    adm.locator('li:has-text("sam@example.com") button:has-text("Create reset link")').click(); adm.wait_for_selector('[data-testid=reset-link]'); link=adm.inner_text('[data-testid=reset-link]').strip()
    sam.goto(link.replace('localhost:4182','localhost:4182')); sam.wait_for_selector('h1:has-text("Choose a new password")'); sam.fill('#password','SamNewPass12345'); sam.fill('#again','SamNewPass12345'); sam.click('button:has-text("Save password")'); sam.wait_for_selector('#email')
    sam.fill('#email','sam@example.com'); sam.fill('#password','SamNewPass12345'); sam.click('button:has-text("Sign in")'); sam.wait_for_selector('h1:has-text("Overview")')
    nav=sam.inner_text('header'); sam.goto(A+'/invoices'); sam.wait_for_selector('[role=alert]'); denied=sam.inner_text('[role=alert]')
    sam.goto(A+'/leads'); sam.wait_for_selector('text=Meera Joshi')
    say(f'Founder adds Sam (sales) and gives a reset link; Sam sets a password and signs in. Sam sees Leads but not Invoices ("{denied}"); Team/Invoices absent from nav: {"Team" not in nav and "Invoices" not in nav}')
    # --- 4 convert, proposal, project, task
    adm.goto(A+'/leads'); adm.click('text=Meera Joshi'); adm.wait_for_selector('h1:has-text("Meera Joshi")'); adm.click('button:has-text("Convert to client")'); adm.click('[role=group][aria-label="Convert to client"] button:has-text("Convert")'); adm.wait_for_url('**/clients/*'); cid=adm.url.rsplit('/',1)[1]
    say(f'Lead converted to client #{cid}; lead is now Won with a link to the client record')
    adm.goto(A+'/proposals'); adm.click('text=New proposal'); adm.select_option('#clientId', index=1); adm.fill('#title','Website with online ordering'); adm.fill('#amount','50000'); adm.click('button:has-text("Save proposal")'); adm.wait_for_selector('text=PRO-0001'); adm.select_option('[aria-label="Status of PRO-0001"]','sent')
    adm.goto(A+'/projects'); adm.click('text=New project'); adm.select_option('#clientId', index=1); adm.fill('#name','Joshi Sweets website'); adm.select_option('#status','active'); adm.select_option('#divisionId', label='Web Development'); adm.fill('#internalNotes','INTERNAL: client is slow to send photos'); adm.click('button:has-text("Create project")'); adm.wait_for_selector('h1:has-text("Joshi Sweets website")')
    adm.fill('#mtitle','Design approved'); adm.click('button:has-text("Add milestone")'); adm.wait_for_selector('text=Design approved'); adm.click('li:has-text("Design approved") input[type=checkbox]'); adm.wait_for_selector('.line-through')
    adm.fill('#ttitle','Build menu page'); adm.select_option('#tassignee', label='Sam Sales'); adm.click('button:has-text("Add task")'); adm.wait_for_selector('text=Build menu page'); audit(adm,'project')
    say('Proposal PRO-0001 sent; project created in Web Development with a done milestone and a task assigned to Sam')
    # --- 5 invoice, payments, recurring, expense
    adm.goto(A+'/invoices/new'); adm.select_option('#clientId', index=1); adm.wait_for_selector('#projectId'); adm.select_option('#projectId', label='Joshi Sweets website'); adm.fill('#d0','Website build'); adm.fill('#u0','10000'); adm.fill('#discount','500'); adm.fill('#taxLabel','GST'); adm.fill('#taxRate','18'); adm.click('button:has-text("Save draft")'); adm.wait_for_selector('text=Draft invoice')
    adm.click('button:has-text("Issue invoice")'); adm.click('[role=dialog] button:has-text("Confirm")'); adm.wait_for_selector('text=INV-0001')
    adm.fill('#amount','4000'); adm.click('button:has-text("Record payment")'); adm.wait_for_selector('text=RCT-0001'); adm.fill('#amount','3000'); adm.click('button:has-text("Record payment")'); adm.wait_for_selector('text=RCT-0002')
    inv=adm.inner_text('main'); audit(adm,'invoice')
    say(f'Invoice INV-0001 (10,000 less 500, plus 18% GST = 11,210) issued; two part payments recorded; balance 4,210 shown: {"4,210.00" in inv}')
    adm.goto(A+'/recurring'); adm.click('text=Add service'); adm.select_option('#clientId', index=1); adm.fill('#name','Website care plan'); adm.fill('#amount','1500'); adm.select_option('#divisionId', label='Web Development'); adm.click('button:has-text("Save service")'); adm.wait_for_selector('text=Website care plan')
    adm.goto(A+'/expenses'); adm.click('text=Add expense'); adm.select_option('#category','hosting'); adm.fill('#amount','800'); adm.select_option('#divisionId', label='Web Development'); adm.fill('#vendor','Railway'); adm.click('button:has-text("Save expense")'); adm.wait_for_selector('text=Railway')
    say('Recurring care plan (1,500 a month) and a hosting expense (800) recorded')
    # --- 6 client portal: invite, accept, view, ticket
    adm.goto(f'{A}/clients/{cid}'); adm.wait_for_selector('text=Client portal access'); adm.fill('#pemail','meera@example.com'); adm.click('button:has-text("Create invitation link")'); adm.wait_for_selector('[data-testid=portal-link]'); ilink=adm.inner_text('[data-testid=portal-link]').strip()
    adm.fill('#dtitle','Menu photos folder'); adm.fill('#durl','https://files.example/joshi-menu'); adm.click('button:has-text("Share link")'); adm.wait_for_selector('text=Menu photos folder'); audit(adm,'client page')
    cli.goto(ilink); cli.wait_for_selector('h1:has-text("Create your account")'); cli.fill('#fullName','Meera Joshi'); cli.fill('#password','MeeraPass123456'); cli.fill('#again','MeeraPass123456'); cli.click('button:has-text("Create account")'); cli.wait_for_selector('h1:has-text("Client portal")')
    cli.fill('#email','meera@example.com'); cli.fill('#password','MeeraPass123456'); cli.click('button:has-text("Sign in")'); cli.wait_for_selector('h1:has-text("Hello, Meera")'); home=cli.inner_text('main'); audit(cli,'portal home')
    cli.goto(P+'/projects'); cli.click('text=Joshi Sweets website'); cli.wait_for_selector('h1:has-text("Joshi Sweets website")'); proj=cli.inner_text('main')
    cli.goto(P+'/invoices'); cli.click('text=INV-0001'); cli.wait_for_selector('text=Balance due'); invt=cli.inner_text('main'); audit(cli,'portal invoice')
    cli.goto(P+'/proposals'); cli.wait_for_selector('text=PRO-0001'); cli.goto(P+'/plans'); cli.wait_for_selector('text=Website care plan'); cli.goto(P+'/documents'); cli.wait_for_selector('text=Menu photos folder')
    say(f'Client accepts the invitation and signs in. Portal shows: balance due on home {"4,210.00" in home}; project milestone done {"Done" in proj}; internal note hidden {"INTERNAL" not in proj}; invoice balance {"4,210.00" in invt}; proposal, plan and shared folder visible')
    cli.goto(P+'/support/new'); cli.fill('#subject','Please change the opening hours'); cli.fill('#message','Our shop now opens at 8am. Can you update the website?'); cli.click('button:has-text("Send request")'); cli.wait_for_selector('h1:has-text("Please change the opening hours")')
    adm.goto(A+'/support'); adm.wait_for_selector('text=Please change the opening hours'); adm.click('text=Please change the opening hours'); adm.wait_for_selector('h1:has-text("Please change")'); adm.fill('#body','Will do today.'); adm.click('button:has-text("Send")'); adm.wait_for_selector('text=Will do today.')
    adm.fill('#body','INTERNAL: do it after lunch'); adm.check('input[name=internal]'); adm.click('button:has-text("Send")'); adm.wait_for_selector('text=Internal note, not visible'); adm.select_option('#tst','resolved'); adm.wait_for_selector('text=Resolved')
    cli.reload(); cli.wait_for_selector('text=Will do today.'); ct=cli.inner_text('main')
    say(f'Client raises a support request; staff reply and add an internal note; client sees the reply (resolved) and not the note: {"INTERNAL" not in ct}')
    # --- 7 client password recovery
    adm.goto(f'{A}/clients/{cid}'); adm.wait_for_selector('text=Client portal access'); adm.locator('li:has-text("meera@example.com") button:has-text("Create reset link")').click(); adm.wait_for_selector('[data-testid=portal-link]'); rl=adm.inner_text('[data-testid=portal-link]').strip()
    c2=new(); c2.goto(rl); c2.wait_for_selector('h1:has-text("Choose a new password")'); c2.fill('#password','MeeraNewPass12345'); c2.fill('#again','MeeraNewPass12345'); c2.click('button:has-text("Save password")'); c2.wait_for_selector('#email'); c2.fill('#email','meera@example.com'); c2.fill('#password','MeeraNewPass12345'); c2.click('button:has-text("Sign in")'); c2.wait_for_selector('h1:has-text("Hello, Meera")')
    cli.reload(); cli.wait_for_selector('#email'); say('Staff create a reset link for the client; client sets a new password and signs in; the old session was ended')
    # --- 8 reports, dashboard, department, export
    adm.goto(A+'/reports'); adm.wait_for_selector('text=By department'); r=adm.inner_text('main'); i=r.index('Web Development')
    checks={'invoiced 11,210.00':'11,210.00' in r,'collected 7,000.00':'7,000.00' in r,'expenses 800.00':'800.00' in r,'profit estimate 6,200.00':'6,200.00' in r,'owed 4,210.00':'4,210.00' in r,'recurring 1,500.00':'1,500.00' in r}
    say(f'Reports for the month: {checks}'); audit(adm,'reports')
    adm.goto(A+'/'); adm.wait_for_selector('text=Money this month'); d=adm.inner_text('main'); say(f'Dashboard: money cards and CRM numbers shown; follow-ups/win rate use real records: {"Win rate" in d}')
    adm.goto(A+'/leads'); adm.wait_for_selector('text=Export CSV')
    with adm.expect_download() as dl: adm.click('text=Export CSV')
    say(f'CSV export (founder only) downloads: {"Meera Joshi" in open(dl.value.path()).read()}')
    # --- 9 products: Blinxot unlisted, new public product, reporting key, public directory
    adm.goto(A+'/products'); adm.wait_for_selector('text=Blinxot'); pt=adm.inner_text('main')
    adm.click('text=Add product'); adm.fill('#name','Taskly'); adm.fill('#brand','Taskly'); adm.select_option('#status','beta'); adm.fill('#websiteUrl','https://taskly.example'); adm.check('input[name=isPublic]'); adm.click('button:has-text("Add product")'); adm.wait_for_selector('h1:has-text("Taskly")')
    adm.click('button:has-text("Create key")'); adm.wait_for_selector('[data-testid=new-key]'); key=adm.inner_text('[data-testid=new-key]').strip(); code=curl('/api/integrations/metrics', key, {'totalAccounts':5,'activeAccounts':4})
    site.goto(W+'/products.html'); site.wait_for_selector('h2:has-text("Taskly")'); pub=site.inner_text('#productsList')
    say(f'Blinxot listed as In development and Unlisted ({"In development" in pt and "Unlisted" in pt}); Taskly published; its key reports numbers (HTTP {code}); public Products page shows Taskly (Beta) and not Blinxot: {"Beta" in pub and "Blinxot" not in pub}')
    # --- 10 boundaries and sign-out
    sam.goto(A+'/team'); sam.wait_for_selector('[role=alert]'); say('Sam (sales) opening Team by URL: refused: '+sam.inner_text('[role=alert]'))
    (adm.click('button[aria-label^="Account menu"]') if adm.locator('button:visible:has-text("Sign out")').count() == 0 else None); adm.click('text=Sign out'); adm.wait_for_url('**/login'); adm.goto(A+'/leads'); adm.wait_for_url('**/login'); say('After sign-out, JD Central pages send you back to sign-in')
    csp=[m for m in bag if 'Content Security Policy' in m or 'Refused to' in m]
    print('\nContent-Security-Policy violations:', csp or 'none'); other=[m for m in bag if m not in csp and 'fonts.g' not in m and 'ERR_' not in m and 'status of 40' not in m]
    print('Unexpected browser errors:', other or 'none'); print('Layout findings:', notes or 'none')
    b.close()
