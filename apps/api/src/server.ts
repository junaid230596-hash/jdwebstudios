import { createApp } from './app.js';
import { config } from './config.js';
import { createPool } from './pool.js';
import { fromPool } from './db.js';
import { PgLeadRepository } from './leads.js';
import { consoleMailer, disabledMailer } from './mailer.js';
import { productionProblems } from './prodcheck.js';
import { startLeadManagerWorker } from './lm/worker.js';

const problems = productionProblems(config);
if (problems.length) { console.error('Refusing to start:\n - ' + problems.join('\n - ')); process.exit(1); }
if (config.NODE_ENV === 'production' && config.DATABASE_SSL === 'false') console.warn('DATABASE_SSL=false: only use this when the database is on the same private network.');

const pool = createPool();
if (!pool) console.warn('DATABASE_URL not set: leads, sign-in and admin routes are unavailable until configured.');
pool?.on('error', (e) => console.error('database pool error', e.message));
const db = pool ? fromPool(pool) : null;
const app = createApp({ db, leadRepo: db ? new PgLeadRepository(db) : null, mailer: config.NODE_ENV === 'production' ? disabledMailer : consoleMailer, accessLog: config.NODE_ENV === 'production' });
// Lead Manager webhooks and reminder emails. No email provider is connected yet, so emails stay queued (and expire after 7 days) until one is added.
const worker = db ? startLeadManagerWorker(db, config.NODE_ENV === 'production' ? null : { async send(to, subject) { console.log(`[dev mail] to ${to}: ${subject}`); } }) : null;
const port = config.PORT ?? config.API_PORT;
const server = app.listen(port, () => console.log(`API listening on port ${port} (${config.NODE_ENV})`));

// Finish in-flight requests, then close the database, when the host stops the app.
let stopping = false;
const stop = (signal: string) => {
  if (stopping) return; stopping = true; console.log(`${signal} received, shutting down`);
  worker?.stop();
  server.close(async () => { await pool?.end().catch(() => undefined); process.exit(0); });
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', () => stop('SIGTERM')); process.on('SIGINT', () => stop('SIGINT'));
