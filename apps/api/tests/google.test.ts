import { describe, expect, it, vi } from 'vitest';
import { generateKeyPairSync, createVerify } from 'node:crypto';
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
vi.hoisted(() => { process.env.GA4_PROPERTY_ID = '123456789'; process.env.SEARCH_CONSOLE_SITE = 'sc-domain:example.com'; });
process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({ client_email: 'svc@example.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
const { searchReport, trafficReport, googleToken } = await import('../src/admin/google.js');

describe('Google Analytics and Search Console', () => {
  it('signs a read-only token request and shapes the reports', async () => {
    const calls: any[] = [];
    const fake = vi.fn(async (url: string, init: any) => {
      calls.push({ url, init });
      if (url.includes('oauth2')) return { ok: true, json: async () => ({ access_token: 'tok-1', expires_in: 3600 }) };
      if (url.includes('analyticsdata')) { const b = JSON.parse(init.body); return { ok: true, json: async () => (b.dimensions ? { rows: [{ dimensionValues: [{ value: '/' }], metricValues: [{ value: '90' }] }, { dimensionValues: [{ value: '/blog-gst-for-small-shops.html' }], metricValues: [{ value: '30' }] }] } : { rows: [{ metricValues: [{ value: '40' }, { value: '55' }, { value: '120' }] }] }) }; }
      return { ok: true, json: async () => ({ rows: [{ keys: ['web design udaipur'], clicks: 12, impressions: 300, ctr: 0.04, position: 6.26 }] }) };
    });
    const t = await trafficReport(30, fake as never); const s = await searchReport(30, fake as never);
    expect(t).toMatchObject({ users: 40, sessions: 55, views: 120 }); expect(t!.topPages[0]).toEqual({ path: '/', views: 90 }); expect(t!.blog).toEqual([{ path: '/blog-gst-for-small-shops.html', views: 30 }]);
    expect(s!.queries[0]).toEqual({ name: 'web design udaipur', clicks: 12, impressions: 300, ctr: 4, position: 6.3 });
    const tokenCall = calls.find((c) => c.url.includes('oauth2')); const assertion = tokenCall.init.body.get('assertion') as string; const [h, p, sig] = assertion.split('.');
    expect(JSON.parse(Buffer.from(h, 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT' }); expect(JSON.parse(Buffer.from(p, 'base64url').toString()).scope).toBe('https://www.googleapis.com/auth/analytics.readonly');
    expect(createVerify('RSA-SHA256').update(`${h}.${p}`).verify(publicKey, sig, 'base64url')).toBe(true);
    expect(calls.find((c) => c.url.includes('searchAnalytics')).url).toContain(encodeURIComponent('sc-domain:example.com'));
    expect(await googleToken('scope-a', (async () => ({ ok: false })) as never)).toBeNull();
  });
});
