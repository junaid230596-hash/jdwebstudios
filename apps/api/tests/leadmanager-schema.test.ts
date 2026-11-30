import { describe, it, expect } from 'vitest';
import { makeDb } from './helpers.js';

async function seed() {
  const db = await makeDb();
  const c1 = (await db.query(`INSERT INTO clients (name) VALUES ('Acme Traders') RETURNING id`)).rows[0].id;
  const c2 = (await db.query(`INSERT INTO clients (name) VALUES ('Globex Retail') RETURNING id`)).rows[0].id;
  const ws = async (client: number, slug: string) => {
    const id = (await db.query(`INSERT INTO lm_workspaces (client_id, name, slug) VALUES ($1,$2,$3) RETURNING id`, [client, slug, slug])).rows[0].id;
    await db.query('SELECT lm_seed_default_stages($1)', [id]);
    return Number(id);
  };
  const stage = async (w: number, key = 'new') => Number((await db.query('SELECT id FROM lm_stages WHERE workspace_id=$1 AND key=$2', [w, key])).rows[0].id);
  return { db, c1, c2, ws, stage };
}
const addLead = (db: any, w: number, s: number, extra = '') =>
  db.query(`INSERT INTO lm_leads (workspace_id, stage_id, name, email${extra ? ', ' + extra.split('|')[0] : ''}) VALUES ($1,$2,'Lead','a@x.com'${extra ? ', ' + extra.split('|')[1] : ''}) RETURNING id`, [w, s]);

describe('migration 009: lead manager schema', () => {
  it('seeds the default eight-stage pipeline per workspace and leaves the agency CRM untouched', async () => {
    const { db, c1, ws } = await seed();
    const w = await ws(c1, 'acme');
    const st = (await db.query('SELECT key FROM lm_stages WHERE workspace_id=$1 ORDER BY position', [w])).rows.map((r: any) => r.key);
    expect(st).toEqual(['new', 'contacted', 'interested', 'qualified', 'proposal_sent', 'negotiation', 'won', 'lost']);
    expect((await db.query('SELECT count(*)::int AS n FROM leads')).rows[0].n).toBe(0);
    expect((await db.query(`SELECT count(*)::int AS n FROM pipeline_stages`)).rows[0].n).toBe(7); // CRM pipeline unchanged
  });
  it('allows only one workspace per client and unique slugs/subdomains', async () => {
    const { db, c1, c2, ws } = await seed();
    await ws(c1, 'acme');
    await expect(ws(c1, 'acme-2')).rejects.toThrow();
    await expect(ws(c2, 'acme')).rejects.toThrow();
    await expect(db.query(`INSERT INTO lm_workspaces (client_id,name,slug,access_mode) VALUES ($1,'G','globex','subdomain')`, [c2])).rejects.toThrow(); // subdomain required
    await expect(db.query(`INSERT INTO lm_workspaces (client_id,name,slug,subdomain) VALUES ($1,'G','globex','Bad_Name')`, [c2])).rejects.toThrow();
  });
  it('makes cross-workspace references impossible at the database level', async () => {
    const { db, c1, c2, ws, stage } = await seed();
    const a = await ws(c1, 'acme'); const b = await ws(c2, 'globex');
    await expect(addLead(db, a, await stage(b))).rejects.toThrow(); // lead in A using B's stage
    const la = (await addLead(db, a, await stage(a))).rows[0].id;
    await expect(db.query(`INSERT INTO lm_lead_activities (workspace_id, lead_id, type, body) VALUES ($1,$2,'note','x')`, [b, la])).rejects.toThrow(); // activity in B on A's lead
    await db.query(`INSERT INTO lm_lead_activities (workspace_id, lead_id, type, body) VALUES ($1,$2,'note','ok')`, [a, la]);
  });
  it('rejects leads with no contact, uppercase emails, and repeated external ids in one workspace only', async () => {
    const { db, c1, c2, ws, stage } = await seed();
    const a = await ws(c1, 'acme'); const b = await ws(c2, 'globex');
    await expect(db.query(`INSERT INTO lm_leads (workspace_id,stage_id,name) VALUES ($1,$2,'No contact')`, [a, await stage(a)])).rejects.toThrow();
    await expect(db.query(`INSERT INTO lm_leads (workspace_id,stage_id,name,email) VALUES ($1,$2,'X','A@X.COM')`, [a, await stage(a)])).rejects.toThrow();
    await addLead(db, a, await stage(a), `external_id|'form-1'`);
    await expect(addLead(db, a, await stage(a), `external_id|'form-1'`)).rejects.toThrow(); // retry must not duplicate
    await addLead(db, b, await stage(b), `external_id|'form-1'`); // same id in another workspace is fine
  });
  it('keeps credentials and logs inside their own workspace and removes children with the workspace', async () => {
    const { db, c1, c2, ws, stage } = await seed();
    const a = await ws(c1, 'acme'); const b = await ws(c2, 'globex');
    const cred = (await db.query(`INSERT INTO lm_api_credentials (workspace_id,label,key_prefix,secret_hash) VALUES ($1,'Website','jdlm_abcd1234','hash') RETURNING id`, [a])).rows[0].id;
    await expect(db.query(`INSERT INTO lm_integration_logs (workspace_id,credential_id,channel,outcome) VALUES ($1,$2,'api','accepted')`, [b, cred])).rejects.toThrow();
    await db.query(`INSERT INTO lm_integration_logs (workspace_id,credential_id,channel,outcome) VALUES ($1,$2,'api','accepted')`, [a, cred]);
    await expect(db.query(`INSERT INTO lm_webhooks (workspace_id,url,signing_secret_enc) VALUES ($1,'http://insecure.example','x')`, [a])).rejects.toThrow(); // https only
    await addLead(db, a, await stage(a));
    await db.query('DELETE FROM lm_workspaces WHERE id=$1', [a]);
    for (const t of ['lm_leads', 'lm_stages', 'lm_api_credentials', 'lm_integration_logs'])
      expect((await db.query(`SELECT count(*)::int AS n FROM ${t} WHERE workspace_id=$1`, [a])).rows[0].n, t).toBe(0);
  });
  it('adds Lead Manager permissions: founder has all, sales can only read', async () => {
    const { db } = await seed();
    const perms = async (role: string) => (await db.query(`SELECT p.key FROM role_permissions rp JOIN roles r ON r.id=rp.role_id JOIN permissions p ON p.id=rp.permission_id WHERE r.key=$1 AND p.key LIKE 'leadmanager.%' ORDER BY p.key`, [role])).rows.map((r: any) => r.key);
    expect(await perms('founder')).toEqual(['leadmanager.export', 'leadmanager.manage', 'leadmanager.read']);
    expect(await perms('sales')).toEqual(['leadmanager.read']);
    expect(await perms('finance')).toEqual([]);
  });
});
