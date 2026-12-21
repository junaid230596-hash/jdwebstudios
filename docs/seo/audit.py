import os, re, json, glob, sys, collections
from bs4 import BeautifulSoup
root = os.environ.get('SITE_ROOT','apps/company-website')
files = sorted(f for f in os.listdir(root) if f.endswith('.html'))
rows = []
titles = collections.defaultdict(list); descs = collections.defaultdict(list); canons = collections.defaultdict(list)
inlinks = collections.Counter()
def exists(h):
    h = h.split('#')[0].split('?')[0]
    if not h: return True
    if h.startswith('/'): h = h[1:]
    if h == '': h = 'index.html'
    return os.path.exists(os.path.join(root, h)) or os.path.exists(os.path.join(root,'public',h))
broken = []
for f in files:
    s = open(os.path.join(root, f), encoding='utf8').read()
    soup = BeautifulSoup(s, 'html.parser')
    g = lambda sel, attr=None: (lambda t: (t.get(attr) if attr else t.get_text(strip=True)) if t else None)(soup.select_one(sel))
    title = g('title'); desc = g('meta[name=description]','content'); can = g('link[rel=canonical]','href')
    robots = g('meta[name=robots]','content')
    h1 = [h.get_text(' ',strip=True) for h in soup.find_all('h1')]
    h2 = len(soup.find_all('h2')); h3=len(soup.find_all('h3'))
    ld = [json.loads(x.string) if x.string else None for x in soup.find_all('script', type='application/ld+json')]
    ldt = []
    for x in ld:
        if isinstance(x, dict): ldt.append(x.get('@type'))
    imgs = soup.find_all('img')
    noalt = sum(1 for i in imgs if i.get('alt') is None)
    nodim = sum(1 for i in imgs if not (i.get('width') and i.get('height')))
    lazy = sum(1 for i in imgs if i.get('loading')=='lazy')
    og = {m.get('property'): m.get('content') for m in soup.find_all('meta') if (m.get('property') or '').startswith('og:')}
    tw = [m.get('name') for m in soup.find_all('meta') if (m.get('name') or '').startswith('twitter:')]
    body = soup.body.get_text(' ',strip=True) if soup.body else ''
    words = len(body.split())
    lang = soup.html.get('lang') if soup.html else None
    hreflang = len(soup.find_all('link', rel='alternate'))
    for a in soup.find_all('a', href=True):
        h = a['href']
        if re.match(r'^(https?:|mailto:|tel:|javascript:|#)', h): continue
        if not exists(h): broken.append((f,h))
        else: inlinks[(h.split('#')[0].lstrip('/') or 'index.html')] += 1
    titles[title].append(f); descs[desc].append(f); canons[can].append(f)
    rows.append(dict(file=f,title=title,tlen=len(title or ''),desc=desc,dlen=len(desc or ''),canonical=can,robots=robots,h1=h1,h2=h2,h3=h3,ld=ldt,imgs=len(imgs),noalt=noalt,nodim=nodim,lazy=lazy,og=sorted(og),tw=len(tw),words=words,lang=lang,viewport=bool(soup.find('meta',attrs={'name':'viewport'})),scripts=len(soup.find_all('script',src=True))))

print(f"{'file':34}{'T':>4}{'D':>5} h1 h2 h3 words img/noalt/nodim robots  ld  og tw canon")
for r in rows:
    print(f"{r['file']:34}{r['tlen']:>4}{r['dlen']:>5} {len(r['h1'])}  {r['h2']:>2} {r['h3']:>2} {r['words']:>5}  {r['imgs']}/{r['noalt']}/{r['nodim']}  {str(r['robots'])[:12]:12} {','.join(map(str,r['ld']))[:22]:22} {len(r['og'])} {r['tw']} {'Y' if r['canonical'] else 'N'}")
print('\nDUP titles:', {k:v for k,v in titles.items() if len(v)>1})
print('DUP desc:', {k[:50] if k else k:v for k,v in descs.items() if len(v)>1})
print('DUP canon:', {k:v for k,v in canons.items() if len(v)>1})
print('BROKEN internal links:', sorted(set(broken)))
sm = open(root+'/public/sitemap.xml').read()
smu = set(re.findall(r'<loc>https://jdwebstudios.com/?([^<]*)</loc>', sm))
print('\nNOT IN SITEMAP:', [f for f in files if f not in smu and not (f=='index.html' and '' in smu)])
print('IN SITEMAP NOT FILE:', [u for u in smu if u and not os.path.exists(os.path.join(root,u))])
print('\nInbound internal link counts (low):', sorted([(inlinks.get(f,0),f) for f in files])[:12])
