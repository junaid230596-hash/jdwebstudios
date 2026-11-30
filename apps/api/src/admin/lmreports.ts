import { Router } from 'express';
import type { Db } from '../db.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { idSchema } from './common.js';
import { buildReport, parseRange, workspaceTable } from '../lm/reports.js';
import { downloadExport, listExports, requestExport } from '../lm/exportroutes.js';

export function lmReportsRouter(db: Db) {
  const r = Router();
  const ws = async (idRaw: unknown) => { const id = idSchema.safeParse(idRaw); return id.success ? (await db.query('SELECT id, name, slug FROM lm_workspaces WHERE id = $1', [id.data])).rows[0] ?? null : null; };

  r.get('/lm/reports', requirePermission('leadmanager.read'), wrap(async (req, res) => {
    const range = parseRange(req.query); if ('error' in range) return void res.status(400).json({ error: range.error });
    let ids: number[]; let workspace: { id: number; name: string } | null = null;
    if (req.query.workspaceId !== undefined && req.query.workspaceId !== '') {
      const w = await ws(req.query.workspaceId); if (!w) return void res.status(404).json({ error: 'Workspace not found.' }); ids = [Number(w.id)]; workspace = { id: Number(w.id), name: w.name };
    } else ids = (await db.query(`SELECT id FROM lm_workspaces WHERE status <> 'archived'`)).rows.map((x: any) => Number(x.id));
    const report = await buildReport(db, ids, range.from, range.to);
    res.json({ ...report, workspace, workspaces: workspace ? undefined : await workspaceTable(db, range.from, range.to) });
  }));

  r.post('/lm/workspaces/:id/exports', requirePermission('leadmanager.export'), wrap(async (req, res) => {
    const w = await ws(req.params.id); if (!w) return void res.status(404).json({ error: 'Workspace not found.' });
    await requestExport(db, req, res, w, 'staff', req.auth!.roles.includes('founder')); // the founder's own requests are approved at once (and logged)
  }));
  r.get('/lm/workspaces/:id/exports', requirePermission('leadmanager.export'), wrap(async (req, res) => {
    const w = await ws(req.params.id); if (!w) return void res.status(404).json({ error: 'Workspace not found.' }); res.json({ exports: await listExports(db, w) });
  }));
  r.get('/lm/workspaces/:id/exports/:eid/download', requirePermission('leadmanager.export'), wrap(async (req, res) => {
    const w = await ws(req.params.id); if (!w) return void res.status(404).json({ error: 'Workspace not found.' }); await downloadExport(db, req, res, w);
  }));
  return r;
}
