// Live contract check: the real Blinxot `npm run hq:report` command talks to the real JD HQ API (in-memory database) over HTTP.
// Usage (from apps/api): BLINXOT_SERVER=/path/to/blinxot/server BLINXOT_DATABASE_URL=postgres://... npx tsx ../../tests/e2e/hq-contract.mts
process.env.CORS_ORIGINS = 'http://localhost:4182'; process.env.RATE_LIMIT_PER_MINUTE = '100000'; process.env.NODE_ENV = 'development';
import fs from 'node:fs'; import path from 'node:path'; import { execFile } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { PGlite } from '@electric-sql/pglite';
const here = path.dirname(fileURLToPath(import.meta.url));
const { createApp } = await import('../../apps/api/src/app.js'); const { PgLeadRepository } = await import('../../apps/api/src/leads.js'); const { hashPassword } = await import('../../apps/api/src/auth/password.js');
const BX = process.env.BLINXOT_SERVER!; const BXDB = process.env.BLINXOT_DATABASE_URL!; if (!BX || !BXDB) { console.error('Set BLINXOT_SERVER and BLINXOT_DATABASE_URL'); process.exit(2); }
const pg = new PGlite(); const dir = path.resolve(here, '../../database/migrations');
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) await pg.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
const wrap = (c: any, tx: boolean): any => { const d: any = { query: async (t: string, p?: any[]) => { const r = await c.query(t, p); return { rows: r.rows, rowCount: r.affectedRows || r.rows.length }; }, transaction: (fn: any) => (tx ? fn(d) : pg.transaction((t) => fn(wrap(t, true)))) }; return d; };
const db = wrap(pg, false);
const u = await db.query(`INSERT INTO users (email, password_hash, full_name, user_type) VALUES ('founder@example.com',$1,'Founder','internal') RETURNING id`, [await hashPassword('CorrectHorse42!')]);
await db.query('INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE key = $2', [u.rows[0].id, 'founder']);
const server = createApp({ db, leadRepo: new PgLeadRepository(db), leadLimit: 1000, integrationLimit: 1000, loginLimit: 1000, globalLimit: 100000 }).listen(4010);
const O = 'http://localhost:4182'; const base = 'http://localhost:4010'; let cookie = '';
const call = async (method: string, p: string, body?: unknown) => { const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Origin: O, Cookie: cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.getSetCookie?.() ?? []; if (sc.length) cookie = sc.map((c) => c.split(';')[0]).join('; '); return { status: r.status, json: await r.json().catch(() => ({})) }; };
let failed = 0; const check = (name: string, ok: boolean, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' -- ' + detail}`); if (!ok) failed++; };
check('founder signs in to JD HQ', (await call('POST', '/api/auth/login', { email: 'founder@example.com', password: 'CorrectHorse42!' })).status === 200);
// HQ already lists Blinxot (seeded by migration 006); create it only if it is missing.
const listed = (await call('GET', '/api/admin/products')).json.products?.find((x: { slug: string }) => x.slug === 'blinxot');
const prod = listed ? { status: 201, json: { id: listed.id } } : await call('POST', '/api/admin/products', { name: 'Blinxot', brand: 'Blinxot by JD Web Studios', status: 'live' }); check('product Blinxot exists in HQ', prod.status === 201 && !!prod.json.id, JSON.stringify(prod.json));
const key = (await call('POST', `/api/admin/products/${prod.json.id}/integration-key`)).json.key as string; check('reporting key issued once', /^jdw_[0-9a-f]{10}_/.test(key));
// Asynchronous on purpose: the JD HQ server runs inside this process and must keep answering while the Blinxot command runs.
const bx = (args: string[], env: Record<string, string>) => new Promise<{ status: number; stdout: string; stderr: string }>((resolve) => execFile('npm', ['run', '--silent', 'hq:report', '--', ...args], { cwd: BX, encoding: 'utf8', env: { ...process.env, DATABASE_URL: BXDB, HQ_REPORT_URL: '', HQ_REPORT_KEY: '', ...env }, timeout: 90_000 }, (e, stdout, stderr) => resolve({ status: e ? Number((e as { code?: number }).code ?? 1) : 0, stdout, stderr })));
const dry = await bx(['--dry-run'], {}); const m = /total accounts (\d+) .*active \(30 days\) (\d+) .*paid accounts (\d+) .*INR ([\d.]+)/.exec(dry.stdout); check('Blinxot dry run computes numbers', !!m, dry.stdout + dry.stderr);
const url = `${base}/api/integrations/metrics`;
const sent = await bx([], { HQ_REPORT_URL: url, HQ_REPORT_KEY: key }); check('Blinxot sends the report; HQ accepts it', sent.status === 0 && /Sent to JD HQ/.test(sent.stdout), sent.stdout + sent.stderr);
const d = (await call('GET', `/api/admin/products/${prod.json.id}`)).json; const row = d.metrics?.[0];
check('HQ stored exactly the numbers Blinxot computed', !!row && !!m && row.totalAccounts === +m[1] && row.activeAccounts === +m[2] && row.paidAccounts === +m[3] && row.monthlyRecurringRevenue === +m[4], JSON.stringify(row) + ' vs ' + m?.slice(1));
check('HQ shows the integration as used and labels the numbers as product-reported', !!d.integration?.lastUsedAt && /not verified/i.test(d.metricsNote));
const again = await bx([], { HQ_REPORT_URL: url, HQ_REPORT_KEY: key }); const d2 = (await call('GET', `/api/admin/products/${prod.json.id}`)).json; check('sending again the same day updates, not duplicates', again.status === 0 && d2.metrics.length === 1);
const bad = await bx([], { HQ_REPORT_URL: url, HQ_REPORT_KEY: 'jdw_0000000000_' + 'x'.repeat(43) }); check('a wrong key is refused with a clear message (exit 3)', bad.status === 3 && /HTTP 401.*Check HQ_REPORT_KEY/.test(bad.stderr), bad.stderr);
await call('POST', `/api/admin/products/${prod.json.id}/integration-key`); const old = await bx([], { HQ_REPORT_URL: url, HQ_REPORT_KEY: key }); check('after the key is replaced in HQ the old key stops working', old.status === 3 && /401/.test(old.stderr), old.stderr);
server.close(); console.log(failed ? `\n${failed} FAILED` : '\nAll contract checks passed'); process.exit(failed ? 1 : 0);
