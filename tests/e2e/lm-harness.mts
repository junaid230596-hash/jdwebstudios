// Starts the real API on port 4000 backed by an in-memory PostgreSQL (PGlite), seeded with test accounts, a client workspace and sample leads.
// Used only by run-lm-browser.sh. NOT for production: the database disappears when the process stops.
process.env.CORS_ORIGINS = 'http://localhost:4182,http://localhost:4183,http://localhost:5174,http://localhost:5175'; // browser-test ports and the normal dev ports
process.env.PUBLIC_ORIGINS = 'http://localhost:4181,http://localhost:5173';
process.env.RATE_LIMIT_PER_MINUTE = '100000';
process.env.API_PUBLIC_URL = 'http://localhost:4000';
process.env.NODE_ENV = 'development';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const here = path.dirname(fileURLToPath(import.meta.url));
const { createApp } = await import('../../apps/api/src/app.js');
const { PgLeadRepository } = await import('../../apps/api/src/leads.js');
const { hashPassword, hashToken, newToken } = await import('../../apps/api/src/auth/password.js');
const { randomBytes } = await import('node:crypto');

const dir = path.resolve(here, '../../database/migrations');
const files = fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort();
let db: any;
if (process.env.HARNESS_DATABASE_URL) {
  // REAL PostgreSQL: a fresh database `jdws_e2e` is created on the given server and migrated.
  const { default: pgLib } = await import('pg'); const { fromPool } = await import('../../apps/api/src/db.js');
  const base = new URL(process.env.HARNESS_DATABASE_URL); const at = (n: string) => { const u = new URL(base); u.pathname = `/${n}`; return u.toString(); };
  const admin = new pgLib.Client({ connectionString: base.toString() }); await admin.connect();
  await admin.query('DROP DATABASE IF EXISTS jdws_e2e WITH (FORCE)'); await admin.query('CREATE DATABASE jdws_e2e'); await admin.end();
  const c = new pgLib.Client({ connectionString: at('jdws_e2e') }); await c.connect();
  for (const f of files) await c.query(fs.readFileSync(path.join(dir, f), 'utf8')); await c.end();
  db = fromPool(new pgLib.Pool({ connectionString: at('jdws_e2e'), max: 8 })); console.log('harness using REAL PostgreSQL');
} else {
  const pg = new PGlite(); for (const f of files) await pg.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
  const wrap = (c: any, tx: boolean): any => { const d: any = {
    query: async (t: string, p?: any[]) => { const r = await c.query(t, p); return { rows: r.rows, rowCount: r.affectedRows || r.rows.length }; },
    transaction: (fn: any) => (tx ? fn(d) : pg.transaction((t) => fn(wrap(t, true)))) }; return d; };
  db = wrap(pg, false);
}

const PASSWORD = 'CorrectHorse42!';
const addUser = async (email: string, name: string, role: string | null, type: 'internal' | 'client') => {
  const u = await db.query(`INSERT INTO users (email, password_hash, full_name, user_type) VALUES ($1,$2,$3,$4) RETURNING id`, [email, await hashPassword(PASSWORD), name, type]);
  if (role) await db.query('INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE key = $2', [u.rows[0].id, role]);
  return u.rows[0].id as string;
};
await addUser('founder@example.com', 'Founder Test', 'founder', 'internal');
await addUser('sales@example.com', 'Sales Test', 'sales', 'internal');
const mkClient = async (name: string, email: string, slug: string) => {
  const c = (await db.query(`INSERT INTO clients (name) VALUES ($1) RETURNING id`, [name])).rows[0].id;
  const cu = await addUser(email, `${name} Owner`, null, 'client'); await db.query('INSERT INTO client_users (user_id, client_id) VALUES ($1,$2)', [cu, c]);
  const ws = (await db.query(`INSERT INTO lm_workspaces (client_id, name, slug, allowed_origins) VALUES ($1,$2,$3,'["http://localhost:4190","http://localhost:5500"]'::jsonb) RETURNING id`, [c, name, slug])).rows[0].id;
  await db.query('SELECT lm_seed_default_stages($1)', [ws]);
  return Number(ws);
};
const acmeWs = await mkClient('Acme Traders', 'owner@acme.test', 'acme'); await mkClient('Globex Retail', 'owner@globex.test', 'globex');
// Manual testing (see docs/LEAD_MANAGER_LOCAL_TESTING.md): HARNESS_SEED_KEYS=1 also creates two ready-to-use keys for Acme and prints them.
if (process.env.HARNESS_SEED_KEYS === '1') {
  const mk = async (label: string, scopes: string[]) => { const prefix = `jdlm_${randomBytes(5).toString('hex')}`; const key = `${prefix}_${newToken()}`;
    await db.query(`INSERT INTO lm_api_credentials (workspace_id,label,key_prefix,secret_hash,scopes) VALUES ($1,$2,$3,$4,$5::jsonb)`, [acmeWs, label, prefix, hashToken(key), JSON.stringify(scopes)]); return key; };
  console.log('\nAcme server key  (curl / API):  ' + await mk('Local server key', ['leads:create']));
  console.log('Acme browser key (embed form from http://localhost:5500): ' + await mk('Local browser key', ['leads:embed']) + '\n');
}

const app = createApp({ db, leadRepo: new PgLeadRepository(db), leadLimit: 1000, integrationLimit: 1000, loginLimit: 1000, globalLimit: 100000, intakeLimit: 1000,
  // The test machine is offline: pretend every webhook address is a public site and every delivery succeeds.
  lmDeliver: { resolve: async () => ['93.184.216.34'], fetchImpl: (async () => ({ status: 200 })) as unknown as typeof fetch } });
app.listen(4000, () => console.log('harness API ready on 4000'));
