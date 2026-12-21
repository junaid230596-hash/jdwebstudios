import { PreviewBar } from '../components/PreviewBar';
import { MediaPicker } from '../components/MediaPicker';
import { useCallback, useEffect, useState } from 'react';
import { api, fmtDate } from '../api';
import { Alert, Card, Field, PageHeader } from '../ui';

type L = { label: string; href: string };
const move = <T,>(a: T[], i: number, d: number) => { const b = [...a]; const j = i + d; if (j < 0 || j >= b.length) return b; [b[i], b[j]] = [b[j], b[i]]; return b; };
const Btn = ({ children, ...p }: any) => <button type="button" className="btn btn-ghost min-h-11" {...p}>{children}</button>;

function Links({ rows, onChange, extra }: { rows: L[]; onChange: (r: L[]) => void; extra?: (i: number) => any }) {
  const set = (i: number, k: keyof L, v: string) => onChange(rows.map((r, n) => (n === i ? { ...r, [k]: v } : r)));
  return (<div className="grid gap-3">{rows.map((r, i) => <div key={i} className="grid gap-2 rounded-xl border border-line p-3">
    <input aria-label="Label" className="field" placeholder="Label" value={r.label} maxLength={40} onChange={(e) => set(i, 'label', e.target.value)} />
    <input aria-label="Link" className="field" placeholder="about.html or https://…" value={r.href} onChange={(e) => set(i, 'href', e.target.value)} />
    {extra?.(i)}
    <div className="flex flex-wrap gap-2"><Btn onClick={() => onChange(move(rows, i, -1))}>Up</Btn><Btn onClick={() => onChange(move(rows, i, 1))}>Down</Btn><Btn onClick={() => onChange(rows.filter((_, n) => n !== i))}>Remove</Btn></div>
  </div>)}<Btn onClick={() => onChange([...rows, { label: '', href: '' }])}>Add link</Btn></div>);
}

export function Editor({ k, title, hint, info, data, reload, deployConfigured, children }: any) {
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [versions, setVersions] = useState<any[] | null>(null); const [note, setNote] = useState('');
  const run = async (fn: () => Promise<any>, ok?: (r: any) => string) => { setErr(''); setMsg(''); try { const r = await fn(); if (ok) setMsg(ok(r)); await reload(); } catch (x) { setErr((x as Error).message); } };
  const save = () => run(() => api(`/admin/site/content/${k}`, { method: 'PUT', body: { data: info.draftData } }), () => 'Draft saved. The website has not changed yet.');
  const publish = () => run(async () => { await api(`/admin/site/content/${k}`, { method: 'PUT', body: { data: info.draftData } }); return api(`/admin/site/content/${k}/publish`, { method: 'POST', body: { note } }); },
    (r) => r.deploy === 'sent' ? 'Published. The website will update in about 1 to 2 minutes.' : r.deploy === 'not_configured' ? 'Published in JD Central. The website rebuild is not connected yet, so it will update the next time the site is deployed.' : 'Published in JD Central, but the website rebuild could not be started. Deploy the website to apply it.');
  return (<Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">{title}</h2><p className="text-sm">{hint}</p>
    <p className="text-sm">{data.published ? `Live: version ${data.version}${data.publishedAt ? `, ${fmtDate(data.publishedAt)}` : ''}.` : 'Not published yet: the website uses its page files as they are.'}{data.hasDraft && ' Unpublished changes saved.'}</p>
    {err && <Alert>{err}</Alert>}{msg && <p role="status">{msg}</p>}
    {children}
    <Field id={`note-${k}`} label="Note for the history (optional)"><input id={`note-${k}`} className="field" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    <div className="flex flex-wrap gap-2"><Btn onClick={save}>Save draft</Btn><button type="button" className="btn btn-primary min-h-11" onClick={publish}>Publish</button>
      {data.hasDraft && <Btn onClick={() => run(() => api(`/admin/site/content/${k}/discard`, { method: 'POST' }))}>Discard draft</Btn>}
      <Btn onClick={() => run(async () => setVersions((await api(`/admin/site/content/${k}/versions`)).versions))}>History</Btn></div>
    {!deployConfigured && <p className="text-sm">Website rebuild is not connected. Add the Vercel deploy hook on the API host to publish automatically.</p>}
    {versions && <ul className="divide-y divide-line">{versions.length === 0 ? <li className="py-2">No published versions yet.</li> : versions.map((v) => <li key={v.version} className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span>Version {v.version} · {fmtDate(v.at)}{v.by ? ` · ${v.by}` : ''}{v.note ? ` · ${v.note}` : ''}</span>
      <Btn onClick={() => run(() => api(`/admin/site/content/${k}/restore/${v.version}`, { method: 'POST' }), () => 'Restored into the draft. Publish to put it on the website.')}>Restore to draft</Btn></li>)}</ul>}
  </Card>);
}

export default function Website() {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [w, setW] = useState<any>({});
  const load = useCallback(async () => { try { const r = await api('/admin/site/content'); setD(r); const norm = Object.fromEntries(Object.entries(r.content).map(([k, v]: any) => [k, v.data])) as any;
      norm.settings = { ...norm.settings, typography: { headingFont: 'default', bodyFont: 'default', ...(norm.settings.typography ?? {}) }, structured: { telephone: '', description: "A digital agency and product studio building websites, custom software, AI solutions and products such as Blinxot.", sameAs: [], ...(norm.settings.structured ?? {}) }, branding: { logo: '', favicon: '', defaultOgImage: '', accent: '', primary: '', ...(norm.settings.branding ?? {}) }, cookie: norm.settings.cookie ?? { text: 'This site uses basic cookies for essential functionality and, only with your consent, for analytics. See our {privacy} for details.', privacyHref: 'privacy-policy.html' } };
      norm.about_page = { ...norm.about_page, team: norm.about_page.team ?? [], milestones: norm.about_page.milestones ?? [] }; setW(norm); } catch (e) { setErr((e as Error).message); } }, []);
  useEffect(() => { void load(); }, [load]);
  if (err) return <Alert>{err}</Alert>; if (!d) return null;
  const up = (k: string, v: any) => setW({ ...w, [k]: v });
  const E = (k: string, title: string, hint: string, body: any) => <Editor k={k} title={title} hint={hint} data={d.content[k]} info={{ draftData: w[k] }} reload={load} deployConfigured={d.deployConfigured}>{body}</Editor>;
  const s = w.settings, n = w.navigation, f = w.footer, r = w.redirects, cp = w.contact_page, ap = w.about_page;
  const T = (id: string, lab: string, v: string, on: (v: string) => void, extra: any = {}) => <Field id={id} label={lab}>{extra.area ? <textarea id={id} className="field" rows={3} maxLength={extra.max} value={v} onChange={(e) => on(e.target.value)} /> : <input id={id} className="field" maxLength={extra.max} value={v} onChange={(e) => on(e.target.value)} />}</Field>;
  return (<div className="grid gap-4"><PageHeader title="Website" subtitle="Edit the public site's menu, footer, contact details, banner and redirects. Nothing changes on the website until you publish." />
    <PreviewBar />
    {E('settings', 'Contact details, copyright and banner', 'Shown in the footer and as a banner at the top of every standard page.', <div className="grid gap-3">
      <Field id="se" label="Contact email"><input id="se" className="field" value={s.contact.email} onChange={(e) => up('settings', { ...s, contact: { ...s.contact, email: e.target.value } })} /></Field>
      <Field id="sw" label="WhatsApp number (digits with country code)"><input id="sw" className="field" inputMode="numeric" value={s.contact.whatsapp} onChange={(e) => up('settings', { ...s, contact: { ...s.contact, whatsapp: e.target.value } })} /></Field>
      <Field id="sa" label="Address"><input id="sa" className="field" value={s.contact.address} onChange={(e) => up('settings', { ...s, contact: { ...s.contact, address: e.target.value } })} /></Field>
      <Field id="sc" label="Copyright text"><input id="sc" className="field" value={s.copyright} onChange={(e) => up('settings', { ...s, copyright: e.target.value })} /></Field>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={s.announcement.enabled} onChange={(e) => up('settings', { ...s, announcement: { ...s.announcement, enabled: e.target.checked } })} />Show announcement banner</label>
      <Field id="st" label="Banner text"><input id="st" className="field" maxLength={160} value={s.announcement.text} onChange={(e) => up('settings', { ...s, announcement: { ...s.announcement, text: e.target.value } })} /></Field>
      <Field id="sl" label="Banner link (optional)"><input id="sl" className="field" value={s.announcement.link} onChange={(e) => up('settings', { ...s, announcement: { ...s.announcement, link: e.target.value } })} /></Field>
      <p className="font-semibold">Logo, icon, colours and sharing image</p>
      {([['sb-l', 'Logo (https link, assets/ file or library image; empty keeps the current logo)', 'logo'], ['sb-f', 'Favicon (the small icon in browser tabs)', 'favicon'], ['sb-o', 'Default sharing image', 'defaultOgImage']] as const).map(([id, lab, k]) => <div key={id} className="grid gap-2"><Field id={id} label={lab}><input id={id} className="field" value={s.branding[k]} onChange={(e) => up('settings', { ...s, branding: { ...s.branding, [k]: e.target.value } })} /></Field><MediaPicker onPick={(p) => up('settings', { ...s, branding: { ...s.branding, [k]: p } })} /></div>)}
      {([['sb-a', 'Accent colour (buttons and highlights), like #B2500D. Empty keeps the current colour.', 'accent'], ['sb-p', 'Main brand colour (headings and navy areas). Empty keeps the current colour.', 'primary']] as const).map(([id, lab, k]) => <div key={id} className="flex flex-wrap items-end gap-2"><div className="grow"><Field id={id} label={lab}><input id={id} className="field" maxLength={7} value={s.branding[k]} onChange={(e) => up('settings', { ...s, branding: { ...s.branding, [k]: e.target.value } })} /></Field></div>{/^#[0-9a-fA-F]{6}$/.test(s.branding[k]) && <span aria-hidden="true" className="mb-2 h-11 w-11 rounded-lg border border-line" style={{ background: s.branding[k] }} />}</div>)}
      <p className="text-sm">Colours must be dark enough for white button text. Logo and colours apply to the standard pages, not the concept sites.</p>
      <p className="font-semibold">Fonts</p>
      <Field id="sf-h" label="Heading font"><select id="sf-h" className="field" value={s.typography.headingFont} onChange={(e) => up('settings', { ...s, typography: { ...s.typography, headingFont: e.target.value } })}><option value="default">Space Grotesk (current)</option><option value="inter">Inter</option><option value="serif">Georgia (serif)</option></select></Field>
      <Field id="sf-b" label="Body font"><select id="sf-b" className="field" value={s.typography.bodyFont} onChange={(e) => up('settings', { ...s, typography: { ...s.typography, bodyFont: e.target.value } })}><option value="default">Inter (current)</option><option value="system">System font</option><option value="serif">Georgia (serif)</option></select></Field>
      <p className="font-semibold">Search engine business details (structured data)</p>
      <Field id="ss-t" label="Business phone (optional)"><input id="ss-t" className="field" value={s.structured.telephone} onChange={(e) => up('settings', { ...s, structured: { ...s.structured, telephone: e.target.value } })} /></Field>
      <Field id="ss-d" label="Business description"><textarea id="ss-d" className="field" rows={3} maxLength={300} value={s.structured.description} onChange={(e) => up('settings', { ...s, structured: { ...s.structured, description: e.target.value } })} /></Field>
      <Field id="ss-s" label="Profile links, one per line (https, up to 8)"><textarea id="ss-s" className="field" rows={3} value={s.structured.sameAs.join('\n')} onChange={(e) => up('settings', { ...s, structured: { ...s.structured, sameAs: e.target.value.split('\n').map((x: string) => x.trim()).filter(Boolean) } })} /></Field>
      <p className="text-sm">Email, logo and sharing image come from the fields above. These details help search engines describe your business.</p>
      <p className="font-semibold">Cookie notice</p>
      <Field id="sk-t" label="Text (put {privacy} where the Privacy Policy link should go)"><textarea id="sk-t" className="field" rows={3} maxLength={400} value={s.cookie.text} onChange={(e) => up('settings', { ...s, cookie: { ...s.cookie, text: e.target.value } })} /></Field>
      <Field id="sk-h" label="Privacy Policy page"><input id="sk-h" className="field" value={s.cookie.privacyHref} onChange={(e) => up('settings', { ...s, cookie: { ...s.cookie, privacyHref: e.target.value } })} /></Field></div>)}
    {E('contact_page', 'Contact page', 'Email, WhatsApp and address come from "Contact details" above. Anything left empty here is not shown. The contact form itself is not editable here.', <div className="grid gap-3">
      {T('cph', 'Page heading', cp.heading, (v) => up('contact_page', { ...cp, heading: v }), { max: 120 })}
      {T('cpb', 'Based in', cp.basedIn, (v) => up('contact_page', { ...cp, basedIn: v }), { max: 120 })}
      {T('cpr', 'Response time', cp.responseTime, (v) => up('contact_page', { ...cp, responseTime: v }), { max: 100 })}
      {T('cpp', 'Phone number (optional)', cp.phone, (v) => up('contact_page', { ...cp, phone: v }), { max: 20 })}
      {T('cpo', 'Business hours (optional)', cp.hours, (v) => up('contact_page', { ...cp, hours: v }), { max: 120 })}
      {T('cpm', 'Map link (optional, https)', cp.mapLink, (v) => up('contact_page', { ...cp, mapLink: v }), { max: 300 })}
      <p className="font-semibold">Social media links (https)</p><Links rows={cp.social} onChange={(social) => up('contact_page', { ...cp, social })} /></div>)}
    {E('about_page', 'About page', 'The heading, introduction and the cards on the About page.', <div className="grid gap-3">
      {T('aph', 'Page heading', ap.heading, (v) => up('about_page', { ...ap, heading: v }), { max: 120 })}
      {T('apl', 'Introduction', ap.lede, (v) => up('about_page', { ...ap, lede: v }), { max: 400, area: true })}
      {ap.sections.map((x: any, i: number) => <div key={i} className="grid gap-2 rounded-xl border border-line p-3">
        {T(`apt${i}`, 'Card title', x.title, (v) => up('about_page', { ...ap, sections: ap.sections.map((y: any, j: number) => (j === i ? { ...y, title: v } : y)) }), { max: 60 })}
        {T(`apx${i}`, 'Card text', x.text, (v) => up('about_page', { ...ap, sections: ap.sections.map((y: any, j: number) => (j === i ? { ...y, text: v } : y)) }), { max: 600, area: true })}
        {T(`apa${i}`, 'Link label (optional)', x.linkLabel, (v) => up('about_page', { ...ap, sections: ap.sections.map((y: any, j: number) => (j === i ? { ...y, linkLabel: v } : y)) }), { max: 40 })}
        {T(`apk${i}`, 'Link address (https, optional)', x.linkHref, (v) => up('about_page', { ...ap, sections: ap.sections.map((y: any, j: number) => (j === i ? { ...y, linkHref: v } : y)) }), { max: 300 })}
        <div className="flex flex-wrap gap-2"><Btn onClick={() => up('about_page', { ...ap, sections: move(ap.sections, i, -1) })}>Up</Btn><Btn onClick={() => up('about_page', { ...ap, sections: move(ap.sections, i, 1) })}>Down</Btn><Btn onClick={() => up('about_page', { ...ap, sections: ap.sections.filter((_: any, j: number) => j !== i) })}>Remove</Btn></div></div>)}
      {ap.sections.length < 8 && <Btn onClick={() => up('about_page', { ...ap, sections: [...ap.sections, { title: '', text: '', linkLabel: '', linkHref: '' }] })}>Add card</Btn>}
      <p className="font-semibold">Team (optional, shown as a section when there are people)</p>
      {ap.team.map((x: any, i: number) => <div key={i} className="grid gap-2 rounded-xl border border-line p-3">
        {T(`atn${i}`, 'Name', x.name, (v) => up('about_page', { ...ap, team: ap.team.map((y: any, j: number) => (j === i ? { ...y, name: v } : y)) }), { max: 60 })}
        {T(`atr${i}`, 'Role', x.role, (v) => up('about_page', { ...ap, team: ap.team.map((y: any, j: number) => (j === i ? { ...y, role: v } : y)) }), { max: 80 })}
        {T(`atb${i}`, 'Short bio', x.bio, (v) => up('about_page', { ...ap, team: ap.team.map((y: any, j: number) => (j === i ? { ...y, bio: v } : y)) }), { max: 400, area: true })}
        {T(`atp${i}`, 'Photo (https, assets/ or library image)', x.photo, (v) => up('about_page', { ...ap, team: ap.team.map((y: any, j: number) => (j === i ? { ...y, photo: v } : y)) }), { max: 300 })}
        <MediaPicker onPick={(p) => up('about_page', { ...ap, team: ap.team.map((y: any, j: number) => (j === i ? { ...y, photo: p } : y)) })} />
        <div className="flex flex-wrap gap-2"><Btn onClick={() => up('about_page', { ...ap, team: move(ap.team, i, -1) })}>Up</Btn><Btn onClick={() => up('about_page', { ...ap, team: move(ap.team, i, 1) })}>Down</Btn><Btn onClick={() => up('about_page', { ...ap, team: ap.team.filter((_: any, j: number) => j !== i) })}>Remove</Btn></div></div>)}
      {ap.team.length < 12 && <Btn onClick={() => up('about_page', { ...ap, team: [...ap.team, { name: '', role: '', bio: '', photo: '' }] })}>Add person</Btn>}
      <p className="font-semibold">Milestones (optional)</p>
      {ap.milestones.map((x: any, i: number) => <div key={i} className="grid gap-2 rounded-xl border border-line p-3">
        {T(`amy${i}`, 'Year or date', x.year, (v) => up('about_page', { ...ap, milestones: ap.milestones.map((y: any, j: number) => (j === i ? { ...y, year: v } : y)) }), { max: 12 })}
        {T(`amt${i}`, 'What happened', x.text, (v) => up('about_page', { ...ap, milestones: ap.milestones.map((y: any, j: number) => (j === i ? { ...y, text: v } : y)) }), { max: 200 })}
        <div className="flex flex-wrap gap-2"><Btn onClick={() => up('about_page', { ...ap, milestones: move(ap.milestones, i, -1) })}>Up</Btn><Btn onClick={() => up('about_page', { ...ap, milestones: move(ap.milestones, i, 1) })}>Down</Btn><Btn onClick={() => up('about_page', { ...ap, milestones: ap.milestones.filter((_: any, j: number) => j !== i) })}>Remove</Btn></div></div>)}
      {ap.milestones.length < 12 && <Btn onClick={() => up('about_page', { ...ap, milestones: [...ap.milestones, { year: '', text: '' }] })}>Add milestone</Btn>}
      {T('apo', 'Location heading', ap.locationHeading, (v) => up('about_page', { ...ap, locationHeading: v }), { max: 160 })}</div>)}
    {E('navigation', 'Main menu', 'Order, labels, links and dropdown items. Untick Show to hide an item.', <Links rows={n.items} onChange={(items) => up('navigation', { items })} extra={(i) => <div className="grid gap-2">
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={n.items[i].enabled} onChange={(e) => up('navigation', { items: n.items.map((x: any, j: number) => (j === i ? { ...x, enabled: e.target.checked } : x)) })} />Show</label>
      <p className="text-sm font-semibold">Dropdown items</p>
      <Links rows={n.items[i].children} onChange={(children) => up('navigation', { items: n.items.map((x: any, j: number) => (j === i ? { ...x, children } : x)) })} /></div>} />)}
    {E('footer', 'Footer', 'Description, link columns and legal links. The contact column comes from the contact details above.', <div className="grid gap-3">
      <Field id="fd" label="Description"><textarea id="fd" className="field" rows={3} maxLength={300} value={f.description} onChange={(e) => up('footer', { ...f, description: e.target.value })} /></Field>
      {f.columns.map((c: any, i: number) => <div key={i} className="grid gap-2 rounded-xl border border-line p-3"><Field id={`fc${i}`} label="Column title"><input id={`fc${i}`} className="field" maxLength={30} value={c.title} onChange={(e) => up('footer', { ...f, columns: f.columns.map((x: any, j: number) => (j === i ? { ...x, title: e.target.value } : x)) })} /></Field>
        <Links rows={c.links} onChange={(links) => up('footer', { ...f, columns: f.columns.map((x: any, j: number) => (j === i ? { ...x, links } : x)) })} />
        <Btn onClick={() => up('footer', { ...f, columns: f.columns.filter((_: any, j: number) => j !== i) })}>Remove column</Btn></div>)}
      {f.columns.length < 3 && <Btn onClick={() => up('footer', { ...f, columns: [...f.columns, { title: '', links: [] }] })}>Add column</Btn>}
      <p className="font-semibold">Legal links</p><Links rows={f.legal} onChange={(legal) => up('footer', { ...f, legal })} /></div>)}
    {E('redirects', 'Redirects', 'Send an old address to a new page. Existing pages and the home page cannot be redirected. These work as instant page redirects, not server redirects.', <div className="grid gap-3">
      {r.rules.map((x: any, i: number) => <div key={i} className="grid gap-2 rounded-xl border border-line p-3"><input aria-label="Old address" className="field" placeholder="/old-page" value={x.from} onChange={(e) => up('redirects', { rules: r.rules.map((y: any, j: number) => (j === i ? { ...y, from: e.target.value } : y)) })} />
        <input aria-label="New address" className="field" placeholder="services.html" value={x.to} onChange={(e) => up('redirects', { rules: r.rules.map((y: any, j: number) => (j === i ? { ...y, to: e.target.value } : y)) })} />
        <Btn onClick={() => up('redirects', { rules: r.rules.filter((_: any, j: number) => j !== i) })}>Remove</Btn></div>)}
      <Btn onClick={() => up('redirects', { rules: [...r.rules, { from: '', to: '' }] })}>Add redirect</Btn></div>)}
  </div>);
}
