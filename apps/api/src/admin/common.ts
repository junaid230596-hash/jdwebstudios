import type { Response } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';

export const TODAY_IST = `(now() AT TIME ZONE 'Asia/Kolkata')::date`;
export const emptyToUndef = (v: unknown) => (v === '' ? undefined : v);
export const optText = (max: number) => z.preprocess(emptyToUndef, z.string().trim().max(max).nullish());
export const dateStr = z.preprocess(emptyToUndef, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine((d) => !Number.isNaN(Date.parse(d)), 'Invalid date').nullish());
export const reqDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine((d) => !Number.isNaN(Date.parse(d)), 'Invalid date');
export const idSchema = z.coerce.number().int().positive().max(2_000_000_000);
export const optUuid = z.preprocess(emptyToUndef, z.string().uuid().nullish());
export const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
export const bad = (res: Response, e: z.ZodError) =>
  res.status(400).json({ error: e.issues[0].message, fields: Object.fromEntries(e.issues.map((i) => [String(i.path[0] ?? 'form'), i.message])) });
export const activeInternalUser = async (db: Db, id: string | null | undefined) =>
  !id || (await db.query(`SELECT 1 FROM users WHERE id = $1 AND is_active AND user_type = 'internal'`, [id])).rows.length > 0;
export const paging = (q: Record<string, unknown>) => {
  const page = Math.max(1, Number(q.page) || 1); const size = Math.min(100, Math.max(1, Number(q.pageSize) || 25));
  return { page, size, offset: (page - 1) * size };
};
export async function nextNumber(tx: Db, key: 'invoice' | 'proposal' | 'receipt') {
  const r = await tx.query(`UPDATE number_sequences SET next_value = next_value + 1 WHERE key = $1 RETURNING prefix, pad, next_value - 1 AS n`, [key]);
  return `${r.rows[0].prefix}${String(r.rows[0].n).padStart(r.rows[0].pad, '0')}`;
}
