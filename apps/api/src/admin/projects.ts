import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { divisionOk } from './departments.js';
import { TODAY_IST, activeInternalUser, bad, dateStr, idSchema, likeEscape, optText, optUuid, paging } from './common.js';

const PRIORITY = z.enum(['low', 'medium', 'high']);
const pFields = {
  clientId: idSchema, name: z.string().trim().min(2).max(150), description: optText(2000), status: z.enum(['planning', 'active', 'on_hold', 'completed', 'cancelled']),
  priority: PRIORITY, startDate: dateStr, dueDate: dateStr, ownerId: optUuid, internalNotes: optText(4000), clientVisible: z.boolean(), divisionId: z.preprocess((v) => (v === '' ? undefined : v), idSchema.nullish()),
};
const createProject = z.object({ ...pFields, status: pFields.status.default('planning'), priority: PRIORITY.default('medium'), clientVisible: pFields.clientVisible.optional() });
const patchProject = z.object(pFields).partial().omit({ clientId: true }).strict();
const mFields = { title: z.string().trim().min(2).max(150), description: optText(1000), dueDate: dateStr, status: z.enum(['pending', 'done']) };
const createMilestone = z.object({ ...mFields, status: mFields.status.default('pending') });
const patchMilestone = z.object(mFields).partial().strict();
const tFields = { title: z.string().trim().min(2).max(200), description: optText(2000), status: z.enum(['todo', 'in_progress', 'done']), priority: PRIORITY, assigneeId: optUuid, dueDate: dateStr, milestoneId: z.preprocess((v) => (v === '' ? undefined : v), idSchema.nullish()) };
const createTask = z.object({ ...tFields, status: tFields.status.default('todo'), priority: PRIORITY.default('medium') });
const patchTask = z.object(tFields).partial().strict();

const PROJECT_SELECT = `SELECT p.id, p.client_id, c.name AS client_name, p.name, p.description, p.status, p.priority,
  to_char(p.start_date,'YYYY-MM-DD') AS start_date, to_char(p.due_date,'YYYY-MM-DD') AS due_date, p.owner_id, o.full_name AS owner_name,
  p.internal_notes, p.completed_at, p.archived_at, p.created_at, p.client_visible, p.division_id, dv.name AS division_name,
  (SELECT count(*)::int FROM tasks t WHERE t.project_id = p.id) AS task_total, (SELECT count(*)::int FROM tasks t WHERE t.project_id = p.id AND t.status = 'done') AS task_done,
  (p.due_date IS NOT NULL AND p.due_date < ${TODAY_IST} AND p.status IN ('planning','active','on_hold')) AS overdue
  FROM projects p JOIN clients c ON c.id = p.client_id LEFT JOIN users o ON o.id = p.owner_id LEFT JOIN divisions dv ON dv.id = p.division_id`;
const projectOut = (r: any) => ({
  id: Number(r.id), clientId: Number(r.client_id), clientName: r.client_name, name: r.name, description: r.description, status: r.status, priority: r.priority,
  startDate: r.start_date, dueDate: r.due_date, ownerId: r.owner_id, ownerName: r.owner_name, internalNotes: r.internal_notes, clientVisible: r.client_visible, divisionId: r.division_id, divisionName: r.division_name, completedAt: r.completed_at,
  archivedAt: r.archived_at, createdAt: r.created_at, taskTotal: r.task_total, taskDone: r.task_done, overdue: r.overdue,
});
const TASK_SELECT = `SELECT t.id, t.project_id, p.name AS project_name, t.milestone_id, t.title, t.description, t.status, t.priority, t.assignee_id, u.full_name AS assignee_name,
  to_char(t.due_date,'YYYY-MM-DD') AS due_date, t.completed_at, (t.due_date IS NOT NULL AND t.due_date < ${TODAY_IST} AND t.status <> 'done') AS overdue
  FROM tasks t JOIN projects p ON p.id = t.project_id LEFT JOIN users u ON u.id = t.assignee_id`;
const taskOut = (r: any) => ({
  id: Number(r.id), projectId: Number(r.project_id), projectName: r.project_name, milestoneId: r.milestone_id == null ? null : Number(r.milestone_id), title: r.title,
  description: r.description, status: r.status, priority: r.priority, assigneeId: r.assignee_id, assigneeName: r.assignee_name, dueDate: r.due_date, overdue: r.overdue,
});
const milestoneOut = (r: any) => ({ id: Number(r.id), title: r.title, description: r.description, dueDate: r.due_date, status: r.status });

function setClauses(map: Record<string, string>, data: Record<string, unknown>, startAt = 2) {
  const keys = Object.keys(data);
  return { keys, sql: keys.map((k, n) => `${map[k]} = $${n + startAt}`).join(', '), vals: keys.map((k) => (data[k] as unknown) ?? null) };
}

export function projectsRouter(db: Db) {
  const r = Router();
  const uid = (req: Request) => req.auth!.user.id;

  r.get('/projects', requirePermission('projects.read'), wrap(async (req, res) => {
    const where: string[] = []; const params: unknown[] = [];
    where.push(req.query.archived === '1' ? 'p.archived_at IS NOT NULL' : 'p.archived_at IS NULL');
    if (typeof req.query.status === 'string' && ['planning', 'active', 'on_hold', 'completed', 'cancelled'].includes(req.query.status)) { params.push(req.query.status); where.push(`p.status = $${params.length}`); }
    const cid = idSchema.safeParse(req.query.clientId); if (cid.success) { params.push(cid.data); where.push(`p.client_id = $${params.length}`); }
    if (typeof req.query.search === 'string' && req.query.search.trim()) { params.push(`%${likeEscape(req.query.search.trim().slice(0, 100))}%`); where.push(`(p.name ILIKE $${params.length} OR c.name ILIKE $${params.length})`); }
    const { page, size, offset } = paging(req.query); const w = `WHERE ${where.join(' AND ')}`;
    const total = Number((await db.query(`SELECT count(*) AS n FROM projects p JOIN clients c ON c.id = p.client_id ${w}`, params)).rows[0].n);
    const rows = (await db.query(`${PROJECT_SELECT} ${w} ORDER BY CASE p.status WHEN 'active' THEN 0 WHEN 'planning' THEN 1 WHEN 'on_hold' THEN 2 ELSE 3 END, p.due_date NULLS LAST, p.id DESC LIMIT ${size} OFFSET ${offset}`, params)).rows;
    res.json({ projects: rows.map(projectOut), total, page, pageSize: size });
  }));

  r.post('/projects', requirePermission('projects.write'), wrap(async (req, res) => {
    const p = createProject.safeParse(req.body); if (!p.success) return void bad(res, p.error); const d = p.data;
    if (d.startDate && d.dueDate && d.dueDate < d.startDate) return void res.status(400).json({ error: 'Due date cannot be before the start date.', fields: { dueDate: 'Due date cannot be before the start date.' } });
    if (!(await db.query('SELECT 1 FROM clients WHERE id = $1 AND archived_at IS NULL', [d.clientId])).rows.length) return void res.status(400).json({ error: 'Choose a valid client.', fields: { clientId: 'Choose a valid client.' } });
    if (!(await activeInternalUser(db, d.ownerId))) return void res.status(400).json({ error: 'Owner is not valid.', fields: { ownerId: 'Choose an active team member.' } });
    if (!(await divisionOk(db, d.divisionId))) return void res.status(400).json({ error: 'Choose an active department.', fields: { divisionId: 'Choose an active department.' } });
    const c = await db.query(`INSERT INTO projects (client_id,name,description,status,priority,start_date,due_date,owner_id,internal_notes,division_id,completed_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, CASE WHEN $4 = 'completed' THEN now() END) RETURNING id`,
      [d.clientId, d.name, d.description ?? null, d.status, d.priority, d.startDate ?? null, d.dueDate ?? null, d.ownerId ?? null, d.internalNotes ?? null, d.divisionId ?? null]);
    await audit(db, { userId: uid(req), action: 'project.created', entity: 'project', entityId: String(c.rows[0].id), ip: req.ip });
    res.status(201).json({ id: Number(c.rows[0].id) });
  }));

  r.get('/projects/:id', requirePermission('projects.read'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Project not found.' });
    const p = (await db.query(`${PROJECT_SELECT} WHERE p.id = $1`, [i.data])).rows[0]; if (!p) return void res.status(404).json({ error: 'Project not found.' });
    const ms = await db.query(`SELECT id, title, description, to_char(due_date,'YYYY-MM-DD') AS due_date, status FROM project_milestones WHERE project_id = $1 ORDER BY due_date NULLS LAST, id`, [i.data]);
    const ts = await db.query(`${TASK_SELECT} WHERE t.project_id = $1 ORDER BY CASE t.status WHEN 'done' THEN 1 ELSE 0 END, t.due_date NULLS LAST, t.id`, [i.data]);
    res.json({ project: projectOut(p), milestones: ms.rows.map(milestoneOut), tasks: ts.rows.map(taskOut) });
  }));

  const PCOLS: Record<string, string> = { name: 'name', description: 'description', status: 'status', priority: 'priority', startDate: 'start_date', dueDate: 'due_date', ownerId: 'owner_id', internalNotes: 'internal_notes', divisionId: 'division_id', clientVisible: 'client_visible' };
  r.patch('/projects/:id', requirePermission('projects.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = patchProject.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Project not found.' }); if (!p.success) return void bad(res, p.error);
    const s = setClauses(PCOLS, p.data); if (!s.keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    if (!(await activeInternalUser(db, p.data.ownerId))) return void res.status(400).json({ error: 'Owner is not valid.', fields: { ownerId: 'Choose an active team member.' } });
    if ('divisionId' in p.data && !(await divisionOk(db, p.data.divisionId))) return void res.status(400).json({ error: 'Choose an active department.', fields: { divisionId: 'Choose an active department.' } });
    const cur = (await db.query(`SELECT to_char(start_date,'YYYY-MM-DD') AS s, to_char(due_date,'YYYY-MM-DD') AS d FROM projects WHERE id = $1`, [i.data])).rows[0];
    if (!cur) return void res.status(404).json({ error: 'Project not found.' });
    const start = 'startDate' in p.data ? p.data.startDate : cur.s; const due = 'dueDate' in p.data ? p.data.dueDate : cur.d;
    if (start && due && due < start) return void res.status(400).json({ error: 'Due date cannot be before the start date.', fields: { dueDate: 'Due date cannot be before the start date.' } });
    const completed = p.data.status ? `, completed_at = CASE WHEN $${s.keys.length + 2}::text = 'completed' THEN COALESCE(completed_at, now()) ELSE NULL END` : '';
    await db.query(`UPDATE projects SET ${s.sql}${completed}, updated_at = now() WHERE id = $1`, [i.data, ...s.vals, ...(p.data.status ? [p.data.status] : [])]);
    await audit(db, { userId: uid(req), action: 'project.updated', entity: 'project', entityId: String(i.data), ip: req.ip, meta: { fields: s.keys } });
    res.json({ ok: true });
  }));

  for (const [path, archive] of [['archive', true], ['restore', false]] as const) {
    r.post(`/projects/:id/${path}`, requirePermission('projects.write'), wrap(async (req, res) => {
      const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Project not found.' });
      const u = await db.query(`UPDATE projects SET archived_at = ${archive ? 'now()' : 'NULL'}, updated_at = now() WHERE id = $1 RETURNING id`, [i.data]);
      if (!u.rows.length) return void res.status(404).json({ error: 'Project not found.' });
      await audit(db, { userId: uid(req), action: archive ? 'project.archived' : 'project.restored', entity: 'project', entityId: String(i.data), ip: req.ip });
      res.json({ ok: true });
    }));
  }

  // milestones (also used as deliverables)
  r.post('/projects/:id/milestones', requirePermission('projects.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = createMilestone.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Project not found.' }); if (!p.success) return void bad(res, p.error);
    if (!(await db.query('SELECT 1 FROM projects WHERE id = $1', [i.data])).rows.length) return void res.status(404).json({ error: 'Project not found.' });
    const m = await db.query(`INSERT INTO project_milestones (project_id,title,description,due_date,status,completed_at) VALUES ($1,$2,$3,$4,$5, CASE WHEN $5 = 'done' THEN now() END) RETURNING id`,
      [i.data, p.data.title, p.data.description ?? null, p.data.dueDate ?? null, p.data.status]);
    res.status(201).json({ id: Number(m.rows[0].id) });
  }));
  const MCOLS: Record<string, string> = { title: 'title', description: 'description', dueDate: 'due_date', status: 'status' };
  r.patch('/milestones/:id', requirePermission('projects.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = patchMilestone.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Milestone not found.' }); if (!p.success) return void bad(res, p.error);
    const s = setClauses(MCOLS, p.data); if (!s.keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    const done = p.data.status ? `, completed_at = CASE WHEN $${s.keys.length + 2}::text = 'done' THEN COALESCE(completed_at, now()) ELSE NULL END` : '';
    const u = await db.query(`UPDATE project_milestones SET ${s.sql}${done} WHERE id = $1 RETURNING id`, [i.data, ...s.vals, ...(p.data.status ? [p.data.status] : [])]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Milestone not found.' }); res.json({ ok: true });
  }));
  r.delete('/milestones/:id', requirePermission('projects.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Milestone not found.' });
    const d = await db.query('DELETE FROM project_milestones WHERE id = $1 RETURNING id', [i.data]);
    if (!d.rows.length) return void res.status(404).json({ error: 'Milestone not found.' });
    await audit(db, { userId: uid(req), action: 'milestone.deleted', entity: 'milestone', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));

  // tasks
  async function taskRefsOk(projectId: number, milestoneId: number | null | undefined, assignee: string | null | undefined) {
    if (milestoneId && !(await db.query('SELECT 1 FROM project_milestones WHERE id = $1 AND project_id = $2', [milestoneId, projectId])).rows.length) return 'Milestone does not belong to this project.';
    if (!(await activeInternalUser(db, assignee))) return 'Assignee is not valid.';
    return null;
  }
  r.post('/projects/:id/tasks', requirePermission('projects.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = createTask.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Project not found.' }); if (!p.success) return void bad(res, p.error); const d = p.data;
    if (!(await db.query('SELECT 1 FROM projects WHERE id = $1', [i.data])).rows.length) return void res.status(404).json({ error: 'Project not found.' });
    const e = await taskRefsOk(i.data, d.milestoneId, d.assigneeId); if (e) return void res.status(400).json({ error: e });
    const t = await db.query(`INSERT INTO tasks (project_id,milestone_id,title,description,status,priority,assignee_id,due_date,completed_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8, CASE WHEN $5 = 'done' THEN now() END) RETURNING id`,
      [i.data, d.milestoneId ?? null, d.title, d.description ?? null, d.status, d.priority, d.assigneeId ?? null, d.dueDate ?? null]);
    await audit(db, { userId: uid(req), action: 'task.created', entity: 'task', entityId: String(t.rows[0].id), ip: req.ip });
    res.status(201).json({ id: Number(t.rows[0].id) });
  }));
  const TCOLS: Record<string, string> = { title: 'title', description: 'description', status: 'status', priority: 'priority', assigneeId: 'assignee_id', dueDate: 'due_date', milestoneId: 'milestone_id' };
  r.patch('/tasks/:id', requirePermission('projects.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = patchTask.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Task not found.' }); if (!p.success) return void bad(res, p.error);
    const s = setClauses(TCOLS, p.data); if (!s.keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    const cur = (await db.query('SELECT project_id FROM tasks WHERE id = $1', [i.data])).rows[0]; if (!cur) return void res.status(404).json({ error: 'Task not found.' });
    const e = await taskRefsOk(Number(cur.project_id), p.data.milestoneId, p.data.assigneeId); if (e) return void res.status(400).json({ error: e });
    const done = p.data.status ? `, completed_at = CASE WHEN $${s.keys.length + 2}::text = 'done' THEN COALESCE(completed_at, now()) ELSE NULL END` : '';
    await db.query(`UPDATE tasks SET ${s.sql}${done}, updated_at = now() WHERE id = $1`, [i.data, ...s.vals, ...(p.data.status ? [p.data.status] : [])]);
    res.json({ ok: true });
  }));
  r.delete('/tasks/:id', requirePermission('projects.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Task not found.' });
    const d = await db.query('DELETE FROM tasks WHERE id = $1 RETURNING id', [i.data]); if (!d.rows.length) return void res.status(404).json({ error: 'Task not found.' });
    await audit(db, { userId: uid(req), action: 'task.deleted', entity: 'task', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));
  r.get('/tasks', requirePermission('projects.read'), wrap(async (req, res) => {
    const where = [`p.archived_at IS NULL`]; const params: unknown[] = [];
    const a = String(req.query.assignee ?? ''); if (a === 'me') { params.push(uid(req)); where.push(`t.assignee_id = $${params.length}`); } else if (/^[0-9a-f-]{36}$/i.test(a)) { params.push(a); where.push(`t.assignee_id = $${params.length}`); }
    if (req.query.open === '1') where.push(`t.status <> 'done'`);
    const rows = (await db.query(`${TASK_SELECT} WHERE ${where.join(' AND ')} ORDER BY t.due_date NULLS LAST, t.id LIMIT 200`, params)).rows;
    res.json({ tasks: rows.map(taskOut) });
  }));
  return r;
}
