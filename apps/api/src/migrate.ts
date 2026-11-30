import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { createPool } from './pool.js';

async function main() {
  const pool = createPool(1);
  if (!pool) { console.error('DATABASE_URL is not set. See .env.example'); process.exit(1); }
  const dir = config.MIGRATIONS_DIR ?? fileURLToPath(new URL('../../../database/migrations', import.meta.url));
  const client = await pool.connect();
  try {
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    let applied = 0;
    for (const f of files) {
      if ((await client.query('SELECT 1 FROM schema_migrations WHERE name=$1', [f])).rowCount) continue;
      await client.query('BEGIN');
      try {
        await client.query(fs.readFileSync(path.join(dir, f), 'utf8'));
        await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [f]);
        await client.query('COMMIT'); console.log('applied', f); applied++;
      } catch (e) { await client.query('ROLLBACK'); throw e; }
    }
    if (!applied) console.log('Database is up to date.');
  } finally { client.release(); await pool.end(); }
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
