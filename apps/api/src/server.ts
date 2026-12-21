import { deployWebsite, promoteDue } from './admin/blog.js';
import { createApp } from './app.js';
import { config } from './config.js';
import { createPool } from './pool.js';
import { fromPool } from './db.js';
import { PgLeadRepository } from './leads.js';
import { consoleMailer, disabledMailer, resendSender, resetMailer, smtpSender } from './mailer.js';
import { productionProblems } from './prodcheck.js';
import { startLeadManagerWorker } from './lm/worker.js';

const problems = productionProblems(config);
if (problems.length) { console.error('Refusing to start:\n - ' + problems.join('\n - ')); process.exit(1); }
if (config.NODE_ENV === 'production' && config.DATABASE_SSL === 'false') console.warn('DATABASE_SSL=false: only use this when the database is on the same private network.');

const pool = createPool();
if (!pool) console.warn('DATABASE_URL not set: leads, sign-in and admin routes are unavailable until configured.');
pool?.on('error', (e) => console.error('database pool error', e.message));
const db = pool ? fromPool(pool) : null;
const email = resendSender(config) ?? smtpSender(config);
if (config.NODE_ENV === 'production') {
  if (!email) console.warn('Email is not configured (RESEND_API_KEY + MAIL_FROM, or SMTP_USER + SMTP_PASS). Password reset emails will not be sent.');
  if (!config.LM_ENCRYPTION_KEY) console.warn('LM_ENCRYPTION_KEY is not set. Two-factor sign-in cannot be turned on until it is.');
}
const app = createApp({ db, leadRepo: db ? new PgLeadRepository(db) : null, mailer: email ? resetMailer(email) : config.NODE_ENV === 'production' ? disabledMailer : consoleMailer, accessLog: config.NODE_ENV === 'production' });
// Lead Manager webhooks and reminder emails. No email provider is connected yet, so emails stay queued (and expire after 7 days) until one is added.
const worker = db ? startLeadManagerWorker(db, email ?? (config.NODE_ENV === 'production' ? null : { async send(to, subject) { console.log(`[dev mail] to ${to}: ${subject}`); } })) : null;
// Scheduled blog posts go live when their time comes, and the website is rebuilt. On a host that sleeps this can run late.
const blogTimer = db ? setInterval(() => void promoteDue(db).then(async (n) => { if (n > 0) { const s = await deployWebsite(); await db.query(`INSERT INTO site_publish_log (action, content_key, deploy_status) VALUES ('blog_scheduled_live','blog',$1)`, [s]); } }).catch((e) => console.error('scheduled posts check failed:', (e as Error).message)), 60_000) : null;
blogTimer?.unref();
const port = config.PORT ?? config.API_PORT;
const server = app.listen(port, () => console.log(`API listening on port ${port} (${config.NODE_ENV})`));

// Finish in-flight requests, then close the database, when the host stops the app.
let stopping = false;
const stop = (signal: string) => {
  if (stopping) return; stopping = true; console.log(`${signal} received, shutting down`);
  worker?.stop(); if (blogTimer) clearInterval(blogTimer);
  server.close(async () => { await pool?.end().catch(() => undefined); process.exit(0); });
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', () => stop('SIGTERM')); process.on('SIGINT', () => stop('SIGINT'));
