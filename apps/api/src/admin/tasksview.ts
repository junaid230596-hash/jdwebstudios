import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { bad, idSchema, likeEscape, TODAY_IST } from './common.js';

/** Company-wide, read-only view of every task in every active project. Changes are made through the existing task endpoints (projects.write). */
export function tasksViewRouter(db: Db) {
  const r = Router();
  r.get('/tasks/overview', requirePermission('projects.read'), wrap(async (req, res) => {
    const f = z.object({ status: z.enum(['todo', 'in_progress', 'done', 'open']).optional(), priority: z.enum(['low', 'medium', 'high']).optional(), assignee: z.union([z.literal('me'), z.literal('none'), z.string().uuid()]).optional(),
      projectId: idSchema.optional(), businessUnitId: idSchema.optional(), overdue: z.literal('1').optional(), q: z.string().trim().max(100).optional() })
      .safeParse(Object.fromEntries(Object.entries(req.query).filter(([, v]) => typeof v === 'string' && v !== '')));
    if (!f.success) return void bad(res, f.error); const d = f.data; const params: unknown[] = []; const where = ['p.archived_at IS NULL'];
    const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
    if (d.status === 'open') where.push(`t.status <> 'done'`); else if (d.status) add('t.status = ?', d.status);
    if (d.priority) add('t.priority = ?', d.priority);
    if (d.assignee === 'me') add('t.assignee_id = ?', req.auth!.user.id); else if (d.assignee === 'none') where.push('t.assignee_id IS NULL'); else if (d.assignee) add('t.assignee_id = ?', d.assignee);
    if (d.projectId) add('t.project_id = ?', d.projectId); if (d.businessUnitId) add('dv.business_unit_id = ?', d.businessUnitId);
    if (d.overdue) where.push(`t.due_date < ${TODAY_IST} AND t.status <> 'done'`);
    if (d.q) add(`(t.title ILIKE ? ESCAPE '\\')`, `%${likeEscape(d.q)}%`);
    const base = `FROM tasks t JOIN projects p ON p.id = t.project_id JOIN clients c ON c.id = p.client_id LEFT JOIN divisions dv ON dv.id = p.division_id LEFT JOIN business_units bu ON bu.id = dv.business_unit_id LEFT JOIN users u ON u.id = t.assignee_id`;
    const rows = (await db.query(`SELECT t.id, t.project_id, p.name AS project_name, c.name AS client_name, bu.name AS business_unit_name, t.title, t.status, t.priority, t.assignee_id, u.full_name AS assignee_name,
        to_char(t.due_date,'YYYY-MM-DD') AS due_date, (t.due_date IS NOT NULL AND t.due_date < ${TODAY_IST} AND t.status <> 'done') AS overdue
      ${base} WHERE ${where.join(' AND ')}
      ORDER BY t.status = 'done', (t.due_date IS NOT NULL AND t.due_date < ${TODAY_IST} AND t.status <> 'done') DESC, CASE t.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, t.due_date NULLS LAST, t.id LIMIT 300`, params)).rows;
    // Company totals ignore the filters, so the numbers at the top always describe the whole company.
    const all = `FROM tasks t JOIN projects p ON p.id = t.project_id WHERE p.archived_at IS NULL`;
    const s = (await db.query(`SELECT count(*) FILTER (WHERE t.status <> 'done')::int AS open, count(*) FILTER (WHERE t.status = 'done')::int AS done,
      count(*) FILTER (WHERE t.status <> 'done' AND t.due_date < ${TODAY_IST})::int AS overdue,
      count(*) FILTER (WHERE t.status <> 'done' AND t.due_date >= ${TODAY_IST} AND t.due_date < ${TODAY_IST} + 7)::int AS "dueThisWeek",
      count(*) FILTER (WHERE t.status <> 'done' AND t.assignee_id IS NULL)::int AS unassigned ${all}`)).rows[0];
    const w = (await db.query(`SELECT u.id, u.full_name, count(*)::int AS open, count(*) FILTER (WHERE t.due_date < ${TODAY_IST})::int AS overdue FROM tasks t JOIN projects p ON p.id = t.project_id JOIN users u ON u.id = t.assignee_id
      WHERE p.archived_at IS NULL AND t.status <> 'done' GROUP BY u.id ORDER BY open DESC, u.full_name LIMIT 20`)).rows;
    res.json({ summary: s, workload: w.map((x) => ({ userId: x.id, name: x.full_name, open: x.open, overdue: x.overdue })), shown: rows.length, truncated: rows.length === 300,
      tasks: rows.map((t) => ({ id: Number(t.id), projectId: Number(t.project_id), projectName: t.project_name, clientName: t.client_name, businessUnitName: t.business_unit_name, title: t.title, status: t.status, priority: t.priority,
        assigneeId: t.assignee_id, assigneeName: t.assignee_name, dueDate: t.due_date, overdue: t.overdue })) });
  }));
  return r;
}
