import { describe, expect, it } from 'vitest';
import { currentIssuer, issuerFor } from '../src/admin/issuer.js';
import { makeDb } from './helpers.js';

describe('company details on invoices', () => {
  it('previews settings on drafts and never rewrites issued records', async () => {
    const db = await makeDb();
    await db.query(`INSERT INTO system_settings (key, value) VALUES ('company.legal_name', 'Example Legal Name')`);
    expect((await currentIssuer(db)).name).toBe('Example Legal Name');
    expect((await issuerFor(db, { status: 'draft' })).name).toBe('Example Legal Name');
    expect((await issuerFor(db, { status: 'issued', issuer: null })).name).toBe('JD Web Studios');
    expect((await issuerFor(db, { status: 'issued', issuer: { name: 'Frozen' } })).name).toBe('Frozen');
  });
});
