import type { Request, Response } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { idSchema } from '../admin/common.js';
import { EXPORT_COLS, MAX_EXPORT_ROWS, buildCsv, countExportRows, createExportRequest, exportState, parseRange } from './reports.js';

export const exportBody = z.object({ from: z.string(), to: z.string() }).strict();
type Ws = { id: number | string; name: string; slug: string };

export async function requestExport(db: Db, req: Request, res: Response, ws: Ws, type: 'staff' | 'client', autoApprove: boolean) {
  const b = exportBody.safeParse(req.body); if (!b.success) return void res.status(400).json({ error: 'Send a start and end date.' });
  const range = parseRange(b.data); if ('error' in range) return void res.status(400).json({ error: range.error });
  const rows = await countExportRows(db, Number(ws.id), range.from, range.to);
  if (rows === 0) return void res.status(400).json({ error: 'There are no leads in that date range.' });
  if (rows > MAX_EXPORT_ROWS) return void res.status(400).json({ error: `That range has ${rows} leads; choose a shorter range (limit ${MAX_EXPORT_ROWS}).` });
  const r = await createExportRequest(db, { workspaceId: Number(ws.id), workspaceName: ws.name, userId: req.auth!.user.id, type, from: range.from, to: range.to, autoApprove, rows });
  await audit(db, { userId: req.auth!.user.id, action: 'leadmanager.export_requested', entity: 'lm_export_request', entityId: String(r.id), ip: req.ip, meta: { workspaceId: Number(ws.id), rows, autoApproved: autoApprove } });
  res.status(201).json({ id: r.id, status: autoApprove ? 'ready' : 'waiting', rows });
}

export async function listExports(db: Db, ws: Ws) {
  const rows = (await db.query(`SELECT ${EXPORT_COLS} FROM lm_export_requests e JOIN approval_requests a ON a.id = e.approval_id WHERE e.workspace_id = $1 ORDER BY e.id DESC LIMIT 50`, [ws.id])).rows;
  return rows.map((r: any) => ({ id: Number(r.id), from: r.from_date, to: r.to_date, createdAt: r.created_at, rowCount: r.row_count, status: exportState(r), note: r.decision_note }));
}

/** One download per approval, within 48 hours, only for the person who asked (the founder may also download). */
export async function downloadExport(db: Db, req: Request, res: Response, ws: Ws) {
  const id = idSchema.safeParse(req.params.eid); if (!id.success) return void res.status(404).json({ error: 'Export not found.' });
  const e = (await db.query(`SELECT ${EXPORT_COLS} FROM lm_export_requests e JOIN approval_requests a ON a.id = e.approval_id WHERE e.id = $1 AND e.workspace_id = $2`, [id.data, ws.id])).rows[0];
  if (!e || (e.requested_by !== req.auth!.user.id && !req.auth!.roles.includes('founder'))) return void res.status(404).json({ error: 'Export not found.' });
  const state = exportState(e);
  if (state === 'waiting') return void res.status(409).json({ error: 'This export is still waiting for approval.' });
  if (state === 'rejected') return void res.status(403).json({ error: 'This export was not approved.' });
  if (state === 'downloaded' || state === 'expired') return void res.status(410).json({ error: state === 'downloaded' ? 'This export was already downloaded. Request a new one if you need the file again.' : 'This export has expired. Request a new one.' });
  let built; try { built = await buildCsv(db, Number(ws.id), e.from_date, e.to_date); } catch { return void res.status(400).json({ error: 'Too many leads now match this range. Request a smaller range.' }); }
  const claimed = await db.query('UPDATE lm_export_requests SET downloaded_at = now(), row_count = $2 WHERE id = $1 AND downloaded_at IS NULL RETURNING id', [e.id, built.rows]);
  if (!claimed.rows.length) return void res.status(410).json({ error: 'This export was already downloaded.' });
  await audit(db, { userId: req.auth!.user.id, action: 'leadmanager.export_downloaded', entity: 'lm_export_request', entityId: String(e.id), ip: req.ip, meta: { workspaceId: Number(ws.id), rows: built.rows } });
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="leads-${ws.slug}-${e.from_date}-to-${e.to_date}.csv"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.send(built.csv);
}
