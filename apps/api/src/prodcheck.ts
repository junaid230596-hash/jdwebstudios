/** Refuses to start in production with settings that would be unsafe or silently broken. Pure, so it can be tested. */
export interface ProdEnv { NODE_ENV: string; DATABASE_URL: string; DATABASE_SSL: string; CORS_ORIGINS: string; PUBLIC_ORIGINS: string; ADMIN_URL: string; PORTAL_URL: string; TRUST_PROXY: number }
const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
const bad = (u: string) => !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(u) || /localhost|127\.0\.0\.1|\[::1\]/i.test(u);

export function productionProblems(e: ProdEnv): string[] {
  if (e.NODE_ENV !== 'production') return [];
  const p: string[] = [];
  if (!e.DATABASE_URL) p.push('DATABASE_URL is not set.');
  for (const [name, v] of [['CORS_ORIGINS', e.CORS_ORIGINS], ['PUBLIC_ORIGINS', e.PUBLIC_ORIGINS]] as const) {
    const o = list(v);
    if (!o.length) p.push(`${name} is empty.`);
    for (const x of o) if (bad(x)) p.push(`${name} must be https origins with no path or trailing slash and no localhost (found "${x}").`);
  }
  for (const [name, v] of [['ADMIN_URL', e.ADMIN_URL], ['PORTAL_URL', e.PORTAL_URL]] as const) if (bad(v)) p.push(`${name} must be an https address with no trailing slash and no localhost (found "${v}").`);
  if (e.TRUST_PROXY < 1) p.push('TRUST_PROXY must be at least 1 behind a proxy, or every visitor will share one rate limit.');
  return p;
}
