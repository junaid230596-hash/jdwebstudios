import type { Db } from './db.js';
export async function audit(db: Db, e: { userId?: string | null; action: string; entity?: string; entityId?: string; ip?: string; meta?: Record<string, unknown> }) {
  try {
    await db.query('INSERT INTO audit_logs (user_id, action, entity, entity_id, ip, meta) VALUES ($1,$2,$3,$4,$5,$6)',
      [e.userId ?? null, e.action, e.entity ?? null, e.entityId ?? null, e.ip ?? null, JSON.stringify(e.meta ?? {})]);
  } catch (err) { console.error('audit log failed', err instanceof Error ? err.message : err); }
}
