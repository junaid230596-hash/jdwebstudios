import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import pgLib from 'pg';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { fromPool, type Db } from '../src/db.js';
import type { Mailer } from '../src/mailer.js';
import { PgLeadRepository } from '../src/leads.js';
import { hashPassword } from '../src/auth/password.js';

export const ORIGIN = 'http://localhost:5173';
export const PASSWORD = 'CorrectHorse42!';

// With TEST_DATABASE_URL set (a PostgreSQL server, any database on it), every test runs on REAL PostgreSQL instead of the in-memory PGlite:
// migrations are applied once to a template database, then each makeDb() clones it. See tests/e2e/run-real-postgres.sh.
let template: Promise<string> | null = null; let dbCounter = 0; const runStamp = Date.now().toString(36); // process ids get reused, so names also carry a time stamp
async function makeRealDb(): Promise<Db> {
  const base = new URL(process.env.TEST_DATABASE_URL!); const at = (name: string) => { const u = new URL(base); u.pathname = `/${name}`; return u.toString(); };
  const dir = path.resolve(__dirname, '../../../database/migrations'); const tpl = `jdws_tpl_${process.pid}_${runStamp}`;
  const admin = new pgLib.Pool({ connectionString: base.toString(), max: 1 });
  try {
    template ??= (async () => {
      await admin.query(`DROP DATABASE IF EXISTS ${tpl}`); await admin.query(`CREATE DATABASE ${tpl}`);
      const c = new pgLib.Client({ connectionString: at(tpl) }); await c.connect();
      try { for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) await c.query(fs.readFileSync(path.join(dir, f), 'utf8')); } finally { await c.end(); }
      return tpl;
    })();
    await template; const name = `t_${process.pid}_${runStamp}_${dbCounter++}`;
    await admin.query(`CREATE DATABASE ${name} TEMPLATE ${tpl}`);
    return fromPool(new pgLib.Pool({ connectionString: at(name), max: 6, idleTimeoutMillis: 1000 }));
  } finally { await admin.end(); }
}

export async function makeDb(): Promise<Db> {
  if (process.env.TEST_DATABASE_URL) return makeRealDb();
  const pg = new PGlite();
  const dir = path.resolve(__dirname, '../../../database/migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) await pg.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
  const wrap = (c: { query: (t: string, p?: any[]) => Promise<any> }, tx: boolean): Db => {
    const db: Db = {
      query: async (t, p) => { const r = await c.query(t, p as any[]); return { rows: r.rows as any[], rowCount: r.affectedRows || r.rows.length }; },
      transaction: (fn) => (tx ? fn(db) : pg.transaction((t) => fn(wrap(t, true)))),
    };
    return db;
  };
  return wrap(pg, false);
}

export async function addUser(db: Db, o: { email: string; roles?: string[]; userType?: 'internal' | 'client'; password?: string; active?: boolean }) {
  const u = await db.query(`INSERT INTO users (email, password_hash, full_name, user_type, is_active) VALUES ($1,$2,'Test User',$3,$4) RETURNING id`,
    [o.email, await hashPassword(o.password ?? PASSWORD), o.userType ?? 'internal', o.active ?? true]);
  for (const r of o.roles ?? []) await db.query('INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE key = $2', [u.rows[0].id, r]);
  return u.rows[0].id as string;
}

export async function setup(loginLimit = 100, integrationLimit = 1000, extra: Partial<Parameters<typeof createApp>[0]> = {}) {
  const db = await makeDb();
  const mails: { to: string; link: string }[] = [];
  const mailer: Mailer = { async sendPasswordReset(to, link) { mails.push({ to, link }); } };
  const app = createApp({ db, mailer, loginLimit, leadRepo: new PgLeadRepository(db), leadLimit: 1000, integrationLimit, ...extra });
  const agent = () => request.agent(app);
  const login = async (email: string, password = PASSWORD) => {
    const a = agent();
    const res = await a.post('/api/auth/login').set('Origin', ORIGIN).send({ email, password });
    return { a, res };
  };
  return { db, app, mails, agent, login };
}
