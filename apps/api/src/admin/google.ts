import { createSign } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requirePermission, wrap } from '../auth/middleware.js';
import { config } from '../config.js';

type Fetch = typeof fetch;
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
let cached: { scope: string; token: string; exp: number } | null = null;

/** A short-lived Google access token from the service account key (signed with its private key). Read-only scopes only. */
export async function googleToken(scope: string, post: Fetch = fetch, now = Date.now()): Promise<string | null> {
  if (cached && cached.scope === scope && cached.exp > now + 60_000) return cached.token;
  let key: { client_email?: string; private_key?: string }; try { key = JSON.parse(config.GOOGLE_SERVICE_ACCOUNT_JSON ?? ''); } catch { return null; }
  if (!key.client_email || !key.private_key) return null;
  const iat = Math.floor(now / 1000); const claim = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 })}`;
  const sig = createSign('RSA-SHA256').update(claim).sign(key.private_key, 'base64url');
  const r = await post('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(15_000), body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${claim}.${sig}` }) });
  if (!r.ok) return null; const j: any = await r.json(); if (!j.access_token) return null;
  cached = { scope, token: j.access_token, exp: now + Number(j.expires_in ?? 3600) * 1000 }; return j.access_token;
}
const num = (v: unknown) => Number(v ?? 0);

export async function trafficReport(days: number, post: Fetch = fetch) {
  const token = config.GA4_PROPERTY_ID ? await googleToken('https://www.googleapis.com/auth/analytics.readonly', post) : null; if (!token) return null;
  const run = async (body: object) => { const r = await post(`https://analyticsdata.googleapis.com/v1beta/properties/${config.GA4_PROPERTY_ID}:runReport`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(20_000), body: JSON.stringify(body) }); if (!r.ok) throw new Error(`Google Analytics answered HTTP ${r.status}`); return (await r.json()) as any; };
  const range = [{ startDate: `${days}daysAgo`, endDate: 'today' }];
  const totals = await run({ dateRanges: range, metrics: [{ name: 'activeUsers' }, { name: 'sessions' }, { name: 'screenPageViews' }] });
  const pages = await run({ dateRanges: range, dimensions: [{ name: 'pagePath' }], metrics: [{ name: 'screenPageViews' }], orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }], limit: 25 });
  const rows = (pages.rows ?? []).map((r: any) => ({ path: String(r.dimensionValues?.[0]?.value ?? ''), views: num(r.metricValues?.[0]?.value) }));
  const t = totals.rows?.[0]?.metricValues ?? [];
  return { users: num(t[0]?.value), sessions: num(t[1]?.value), views: num(t[2]?.value), topPages: rows.slice(0, 10), blog: rows.filter((r: any) => /^\/blog-/.test(r.path)).slice(0, 10) };
}

export async function searchReport(days: number, post: Fetch = fetch) {
  const site = config.SEARCH_CONSOLE_SITE; const token = site ? await googleToken('https://www.googleapis.com/auth/webmasters.readonly', post) : null; if (!token || !site) return null;
  const end = new Date(Date.now() - 2 * 864e5); const start = new Date(+end - days * 864e5); const d = (x: Date) => x.toISOString().slice(0, 10);
  const q = async (dimension: string) => { const r = await post(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(20_000), body: JSON.stringify({ startDate: d(start), endDate: d(end), dimensions: [dimension], rowLimit: 10 }) }); if (!r.ok) throw new Error(`Search Console answered HTTP ${r.status}`); return ((await r.json()) as any).rows ?? []; };
  const shape = (rows: any[]) => rows.map((r) => ({ name: String(r.keys?.[0] ?? ''), clicks: num(r.clicks), impressions: num(r.impressions), ctr: Math.round(num(r.ctr) * 1000) / 10, position: Math.round(num(r.position) * 10) / 10 }));
  return { queries: shape(await q('query')), pages: shape(await q('page')) };
}

export function googleRouter() {
  const r = Router();
  r.get('/site/analytics/google', requirePermission('content.manage'), requirePermission('leads.read'), wrap(async (req, res) => {
    const days = z.coerce.number().int().refine((n) => [30, 90, 365].includes(n)).catch(30).parse(req.query.days); const out: Record<string, unknown> = { days, traffic: null, search: null, errors: [] as string[] };
    for (const [k, fn] of [['traffic', trafficReport], ['search', searchReport]] as const) { try { out[k] = await fn(days); } catch (e) { (out.errors as string[]).push((e as Error).message); } }
    out.configured = { traffic: !!(config.GA4_PROPERTY_ID && config.GOOGLE_SERVICE_ACCOUNT_JSON), search: !!(config.SEARCH_CONSOLE_SITE && config.GOOGLE_SERVICE_ACCOUNT_JSON) };
    res.setHeader('Cache-Control', 'private, max-age=300'); res.json(out);
  }));
  return r;
}
