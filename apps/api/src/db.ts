import type pg from 'pg';
export interface Db {
  query<T = any>(text: string, params?: unknown[]): Promise<{ rows: T[]; rowCount: number }>;
  /** Run several queries as one all-or-nothing unit. */
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}
const wrapClient = (c: { query: (t: string, p?: any[]) => Promise<pg.QueryResult> }): Db => {
  const db: Db = {
    query: async (text, params) => { const r = await c.query(text, params as any[]); return { rows: r.rows, rowCount: r.rowCount ?? 0 }; },
    transaction: (fn) => fn(db), // already inside a transaction
  };
  return db;
};
export const fromPool = (pool: pg.Pool): Db => ({
  query: async (text, params) => { const r = await pool.query(text, params as any[]); return { rows: r.rows, rowCount: r.rowCount ?? 0 }; },
  transaction: async (fn) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const out = await fn(wrapClient(client));
      await client.query('COMMIT');
      return out;
    } catch (e) { await client.query('ROLLBACK').catch(() => undefined); throw e; }
    finally { client.release(); }
  },
});
