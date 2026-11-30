import type { Db } from '../db.js';
import { deliverDue } from './webhooks.js';
import { queueScheduled, sendOutbox, type LeadMailSender } from './notify.js';

/** Runs every minute inside the API process. Safe with several instances (rows are claimed with SKIP LOCKED) and never throws. */
export function startLeadManagerWorker(db: Db, sender: LeadMailSender | null, everyMs = 60_000) {
  let busy = false;
  const tick = async () => {
    if (busy) return; busy = true;
    try { await queueScheduled(db); await deliverDue(db); await sendOutbox(db, sender); }
    catch (e) { console.error('lead manager worker error', (e as Error).message); }
    finally { busy = false; }
  };
  const t = setInterval(tick, everyMs); t.unref();
  return { stop: () => clearInterval(t), tick };
}
