import os,re,json,sys,collections
from bs4 import BeautifulSoup
R=os.environ.get('SITE_ROOT','apps/company-website'); SITE='https://jdwebstudios.com'
files=sorted(f for f in os.listdir(R) if f.endswith('.html'))
errs=[];warn=[];ok=0
pages={}
for f in files:
    s=open(f'{R}/{f}',encoding='utf8').read(); soup=BeautifulSoup(s,'html.parser'); pages[f]=(s,soup)
sm=open(R+'/public/sitemap.xml').read()
locs=re.findall(r'<loc>([^<]+)</loc>',sm)
assert len(locs)==len(set(locs)),'dup sitemap locs'
canon={}
for f,(s,soup) in pages.items():
    robots=(soup.find('meta',attrs={'name':'robots'}) or {}).get('content','') if soup.find('meta',attrs={'name':'robots'}) else ''
    c=soup.find('link',rel='canonical'); canon[f]=c['href'] if c else None
    idx='noindex' not in robots
    t=soup.title.string; d=(soup.find('meta',attrs={'name':'description'}) or {}).get('content','') if soup.find('meta',attrs={'name':'description'}) else ''
    if idx and f!='404.html':
        exp=SITE+'/' if f=='index.html' else f'{SITE}/{f}'
        if canon[f]!=exp: errs.append(f'{f}: canonical {canon[f]} != {exp}')
        if exp not in locs: errs.append(f'{f}: indexable but not in sitemap')
        if len(soup.find_all('h1'))!=1: errs.append(f'{f}: h1 count')
        if not 25<=len(t)<=65: warn.append(f'{f}: title length {len(t)}')
        if not 80<=len(d)<=165: warn.append(f'{f}: desc length {len(d)}')
        og=lambda k:(soup.find('meta',attrs={'property':k}) or {}).get('content')
        if og('og:title')!=t: errs.append(f'{f}: og:title != title')
        if og('og:description')!=d: errs.append(f'{f}: og:description != description')
        if og('og:url')!=canon[f]: errs.append(f'{f}: og:url != canonical')
        if 'og:locale' not in s: errs.append(f'{f}: no og:locale')
    else:
        exp=SITE+'/'+f
        if exp in locs: errs.append(f'{f}: noindex page in sitemap')
    # JSON-LD
    for x in soup.find_all('script',type='application/ld+json'):
        try: d=json.loads(x.string)
        except Exception as e: errs.append(f'{f}: bad JSON-LD {e}'); continue
        nodes=d.get('@graph',[d]) if isinstance(d,dict) else d
        for n in nodes:
            ty=n.get('@type'); tys=ty if isinstance(ty,list) else [ty]
            if 'Organization' in tys:
                for k in('name','url','logo','address','telephone','contactPoint','founder'):
                    if k not in n: errs.append(f'{f}: org missing {k}')
            if 'BlogPosting' in tys:
                for k in('headline','datePublished','dateModified','author','publisher','image','mainEntityOfPage'):
                    if k not in n: errs.append(f'{f}: article missing {k}')
            if 'Service' in tys:
                for k in('serviceType','provider','url','description','@id'):
                    if k not in n: errs.append(f'{f}: service missing {k}')
            if 'BreadcrumbList' in tys:
                if [i['position'] for i in n['itemListElement']]!=list(range(1,len(n['itemListElement'])+1)): errs.append(f'{f}: breadcrumb positions')
            blob=json.dumps(n)
            if re.search(r'aggregateRating|"review"|"award"',blob): errs.append(f'{f}: forbidden schema property')
    # internal links + ids
    ids=[e['id'] for e in soup.find_all(id=True)]
    for i,c in collections.Counter(ids).items():
        if c>1: errs.append(f'{f}: duplicate id {i}')
    for a in soup.find_all('a',href=True):
        h=a['href']
        if re.match(r'^(https?:|mailto:|tel:|#|javascript:)',h): continue
        p=h.split('#')[0]
        if p and not os.path.exists(f'{R}/{p}') and not os.path.exists(f'{R}/public/{p}'): warn.append(f'{f}: broken link {h}')
for u in locs:
    p=u.replace(SITE,'').lstrip('/') or 'index.html'
    if not os.path.exists(f'{R}/{p}'): errs.append(f'sitemap URL missing file: {u}')
print('pages checked:',len(files),'| sitemap urls:',len(locs))
print('ERRORS:',len(errs)); [print('  ',e) for e in errs]
print('WARNINGS:',len(warn)); [print('  ',w) for w in warn]
