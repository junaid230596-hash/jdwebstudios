import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { config } from '../config.js';
import { requirePermission, wrap } from '../auth/middleware.js';

const text = (max: number) => z.string().trim().max(max);
/** The only settings that exist. Anything else is rejected, so this table can never hold secrets or arbitrary data. */
export const SETTING_DEFS = {
  'company.display_name': { label: 'Company name', schema: text(100).min(2), group: 'Company' },
  'company.legal_name': { label: 'Legal name (as on invoices)', schema: text(150), group: 'Company' },
  'company.contact_email': { label: 'Contact email', schema: z.union([z.literal(''), text(254).email()]), group: 'Company' },
  'company.contact_phone': { label: 'Contact phone', schema: text(30).regex(/^[0-9+()\-\s]*$/, 'Use digits, spaces, + ( ) and - only.'), group: 'Company' },
  'company.address': { label: 'Address', schema: text(300), group: 'Company' },
  'company.website': { label: 'Website', schema: z.union([z.literal(''), text(200).url().refine((u) => /^https?:\/\//i.test(u), 'Start with https://')]), group: 'Company' },
  'finance.default_currency': { label: 'Default currency', schema: z.enum(['INR', 'USD', 'EUR', 'GBP', 'AED']), group: 'Finance' },
  'finance.default_payment_terms_days': { label: 'Default payment terms (days)', schema: z.string().regex(/^\d{1,3}$/, 'Whole number of days, 0 to 365.').refine((v) => Number(v) <= 365, 'Whole number of days, 0 to 365.'), group: 'Finance' },
  'finance.invoice_note': { label: 'Note to show on invoices', schema: text(500), group: 'Finance' },
} as const;
type Key = keyof typeof SETTING_DEFS;
export const DEFAULTS: Record<Key, string> = {
  'company.display_name': 'JD Web Studios', 'company.legal_name': '', 'company.contact_email': '', 'company.contact_phone': '',
  'company.address': '', 'company.website': 'https://jdwebstudios.com', 'finance.default_currency': 'INR',
  'finance.default_payment_terms_days': '15', 'finance.invoice_note': '',
};

export async function loadSettings(db: Db): Promise<Record<Key, string>> {
  const rows = (await db.query('SELECT key, value FROM system_settings')).rows;
  const out = { ...DEFAULTS };
  for (const r of rows) if (r.key in SETTING_DEFS) out[r.key as Key] = r.value;
  return out;
}

export function settingsRouter(db: Db) {
  const r = Router();

  // Visible to any signed-in staff member; none of this is secret.
  r.get('/settings', wrap(async (_req, res) => {
    const values = await loadSettings(db);
    res.json({ settings: (Object.keys(SETTING_DEFS) as Key[]).map((k) => ({ key: k, label: SETTING_DEFS[k].label, group: SETTING_DEFS[k].group, value: values[k] })) });
  }));

  // What the server is and is not connected to. Booleans and labels only: no keys, URLs with credentials, or secrets.
  r.get('/settings/status', requirePermission('settings.manage'), wrap(async (_req, res) => {
    const migrations = await db.query(`SELECT to_regclass('public.schema_migrations') AS t`).then(async (q) => q.rows[0].t
      ? Number((await db.query('SELECT count(*) AS n FROM schema_migrations')).rows[0].n) : null).catch(() => null);
    const keysSaved = await db.query(`SELECT count(*)::int AS n FROM ai_provider_settings WHERE api_key_enc IS NOT NULL`).then((q) => q.rows[0].n as number).catch(() => 0);
    res.json({
      environment: config.NODE_ENV, sessionHours: config.SESSION_HOURS, migrationsApplied: migrations,
      emailProvider: (config.RESEND_API_KEY && config.MAIL_FROM) || (config.SMTP_USER && config.SMTP_PASS)
        ? { connected: true, note: 'Email settings are present. Send yourself a password reset to confirm delivery.' }
        : { connected: false, note: 'No email provider is connected. Password reset links are handed over by the founder.' },
      leadManagerEncryptionKey: { configured: Boolean(config.LM_ENCRYPTION_KEY) },
      aiProviders: { connected: false, keysSaved, note: keysSaved ? `${keysSaved} provider key(s) saved (encrypted). Nothing in JD Central calls an AI provider yet.` : 'No AI provider key is saved.' },
    });
  }));

  r.patch('/settings', requirePermission('settings.manage'), wrap(async (req, res) => {
    const body = z.record(z.string(), z.unknown()).safeParse(req.body);
    const keys = body.success ? Object.keys(body.data) : [];
    if (!body.success || !keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    const clean: Partial<Record<Key, string>> = {}; const fields: Record<string, string> = {};
    for (const k of keys) {
      if (!(k in SETTING_DEFS)) return void res.status(400).json({ error: `Unknown setting: ${k.slice(0, 40)}.` });
      const p = SETTING_DEFS[k as Key].schema.safeParse(body.data[k]);
      if (!p.success) fields[k] = p.error.issues[0].message; else clean[k as Key] = p.data as string;
    }
    if (Object.keys(fields).length) return void res.status(400).json({ error: Object.values(fields)[0], fields });
    await db.transaction(async (tx) => {
      for (const [k, v] of Object.entries(clean))
        await tx.query(`INSERT INTO system_settings (key, value, updated_by, updated_at) VALUES ($1,$2,$3, now())
          ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, [k, v, req.auth!.user.id]);
    });
    await audit(db, { userId: req.auth!.user.id, action: 'settings.updated', entity: 'settings', ip: req.ip, meta: { keys: Object.keys(clean) } });
    res.json({ ok: true });
  }));
  return r;
}
