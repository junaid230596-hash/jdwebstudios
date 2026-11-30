import fs from 'node:fs';
import readline from 'node:readline';
import { Writable } from 'node:stream';
import { z } from 'zod';
import { config } from './config.js';
import { fromPool } from './db.js';
import { createPool } from './pool.js';
import { audit } from './audit.js';
import { hashPassword, passwordSchema } from './auth/password.js';

let muted = false;
const out = new Writable({ write(chunk, enc, cb) { if (!muted) process.stdout.write(chunk, enc); cb(); } });
// Interactive terminal: hidden password prompts. Piped input (used for testing): read all lines up front.
const piped = process.stdin.isTTY ? null : fs.readFileSync(0, 'utf8').split(/\r?\n/);
const rl = readline.createInterface({ input: process.stdin, output: out, terminal: true });
const ask = (q: string, hide = false) => new Promise<string>((res) => {
  process.stdout.write(q);
  if (piped) { process.stdout.write('\n'); return res(piped.shift() ?? ''); }
  muted = hide;
  rl.question('', (a) => { muted = false; if (hide) process.stdout.write('\n'); res(a); });
});

async function main() {
  if (!config.DATABASE_URL) { console.error('DATABASE_URL is not set. See .env.example'); process.exit(1); }
  const pool = createPool(1)!;
  const db = fromPool(pool);
  if ((await db.query(`SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.key = 'founder'`)).rows.length) {
    console.error('A founder account already exists. Use the password reset flow instead.'); process.exit(1);
  }
  const email = z.string().trim().toLowerCase().email().parse(await ask('Founder email: '));
  const name = z.string().trim().min(2).max(100).parse(await ask('Founder full name: '));
  const pw = passwordSchema.parse(await ask('Password (min 12 chars, letters and numbers): ', true));
  if (pw !== (await ask('Repeat password: ', true))) { console.error('Passwords do not match.'); process.exit(1); }
  const u = await db.query(`INSERT INTO users (email, password_hash, full_name, user_type) VALUES ($1,$2,$3,'internal') RETURNING id`, [email, await hashPassword(pw), name]);
  await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE key = 'founder'`, [u.rows[0].id]);
  await audit(db, { userId: u.rows[0].id, action: 'founder.provisioned', entity: 'user', entityId: u.rows[0].id });
  console.log('Founder account created. You can now sign in.');
  rl.close(); await pool.end();
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
