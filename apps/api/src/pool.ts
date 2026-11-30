import pg from 'pg';
import { config } from './config.js';

export function createPool(max = 5): pg.Pool | null {
  if (!config.DATABASE_URL) return null;
  const useSsl = config.DATABASE_SSL === 'true' || (config.DATABASE_SSL === 'auto' && config.NODE_ENV === 'production');
  return new pg.Pool({
    connectionString: config.DATABASE_URL, max, ssl: useSsl ? { rejectUnauthorized: true } : undefined,
    connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000,
  });
}
