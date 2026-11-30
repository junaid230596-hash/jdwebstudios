import fs from 'node:fs';
import readline from 'node:readline';
import { Writable } from 'node:stream';
import { z } from 'zod';
import { config } from './config.js';
import { createPool } from './pool.js';
import { fromPool } from './db.js';
import { audit } from './audit.js';
import { hashPassword, passwordSchema } from './auth/password.js';

// Last-resort recovery for whoever runs the server (for example if the founder forgets their password and no email is set up).
// Needs DATABASE_URL, so only someone with access to the database or hosting settings can use it.
let muted = false;
const out = new Writable({ write(chunk, enc, cb) { if (!muted) process.stdout.write(chunk, enc); cb(); } });
const piped = process.stdin.isTTY ? null : fs.readFileSync(0, 'utf8').split(/\r?\n/);
const rl = readline.createInterface({ input: process.stdin, output: out, terminal: true });
const ask = (q: string, hide = false) => new Promise<string>((res) => {
  process.stdout.write(q);
  if (piped) { process.stdout.write('\n'); return res(piped.shift() ?? ''); }
  muted = hide; rl.question('', (a) => { muted = false; if (hide) process.stdout.write('\n'); res(a); });
});

async function main() {
  if (!config.DATABASE_URL) { console.error('DATABASE_URL is not set.'); process.exit(1); }
  const pool = createPool(1)!; const db = fromPool(pool);
  const email = z.string().trim().toLowerCase().email().parse(await ask('Email of the account: '));
  const u = (await db.query('SELECT id FROM users WHERE email = $1', [email])).rows[0];
  if (!u) { console.error('No account with that email.'); process.exit(1); }
  const pw = passwordSchema.parse(await ask('New password (min 12 chars, letters and numbers): ', true));
  if (pw !== (await ask('Repeat new password: ', true))) { console.error('Passwords do not match.'); process.exit(1); }
  await db.query('UPDATE users SET password_hash = $1, failed_attempts = 0, locked_until = NULL, is_active = true, updated_at = now() WHERE id = $2', [await hashPassword(pw), u.id]);
  await db.query('DELETE FROM sessions WHERE user_id = $1', [u.id]);
  await audit(db, { userId: u.id, action: 'password.reset_by_server_command', entity: 'user', entityId: u.id });
  console.log('Password changed. All existing sign-ins for that account were ended.');
  rl.close(); await pool.end();
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
