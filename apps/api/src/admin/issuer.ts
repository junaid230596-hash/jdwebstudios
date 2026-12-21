import type { Db } from '../db.js';
import { loadSettings } from './settings.js';

export async function currentIssuer(db: Db) {
  const s = await loadSettings(db);
  return { name: s['company.legal_name'] || s['company.display_name'], address: s['company.address'], email: s['company.contact_email'],
    phone: s['company.contact_phone'], website: s['company.website'], note: s['finance.invoice_note'] };
}
/** A draft previews today's settings. An issued record shows only what was frozen; older records keep the original name. */
export const issuerFor = async (db: Db, row: { status: string; issuer?: unknown }) =>
  row.status === 'draft' ? currentIssuer(db) : (row.issuer ?? { name: 'JD Web Studios' });
