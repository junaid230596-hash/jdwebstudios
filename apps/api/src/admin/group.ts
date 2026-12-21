import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';

export function groupRouter(db: Db) {
  const r = Router();

  r.get('/group/overview', requirePermission('group_reports.read'), wrap(async (_req, res) => {
    const org = (await db.query(`SELECT id, key, name, organization_type, description FROM organizations WHERE key = 'jd-web-studios' AND is_active`)).rows[0];
    if (!org) return void res.status(404).json({ error: 'Group organization has not been initialized. Apply migration 008_group_management.sql.' });
    const units = (await db.query(`SELECT b.id, b.key, b.name, b.unit_type, b.website_url, b.status,
      (SELECT count(*)::int FROM org_departments d WHERE d.business_unit_id = b.id AND d.is_active) AS department_count,
      (SELECT count(*)::int FROM job_positions p JOIN org_departments d ON d.id = p.department_id WHERE d.business_unit_id = b.id AND p.is_active) AS position_count
      FROM business_units b WHERE b.organization_id = $1 ORDER BY b.id`, [org.id])).rows;
    const departments = (await db.query(`SELECT d.id, d.key, d.name, d.department_scope, d.description,
      (SELECT count(*)::int FROM job_positions p WHERE p.department_id = d.id AND p.is_active) AS position_count
      FROM org_departments d WHERE d.is_active ORDER BY CASE d.department_scope WHEN 'group' THEN 0 WHEN 'agency' THEN 1 ELSE 2 END, d.name`)).rows;
    const positions = (await db.query(`SELECT p.id, p.key, p.title, p.position_type, p.responsibilities, p.is_founder_reserved,
      d.name AS department_name, d.department_scope
      FROM job_positions p JOIN org_departments d ON d.id = p.department_id WHERE p.is_active ORDER BY d.department_scope, d.name, p.title`)).rows;
    const workforce = (await db.query(`SELECT worker_type, status, count(*)::int AS count FROM workforce_profiles GROUP BY worker_type, status ORDER BY worker_type, status`)).rows;
    const aiAssignments = (await db.query(`SELECT status, count(*)::int AS count FROM ai_worker_assignments GROUP BY status ORDER BY status`)).rows;
    const goals = (await db.query(`SELECT status, count(*)::int AS count FROM strategic_goals GROUP BY status ORDER BY status`)).rows;
    const approvals = (await db.query(`SELECT status, count(*)::int AS count FROM approval_requests GROUP BY status ORDER BY status`)).rows;
    res.json({ organization: org, units, departments, positions, workforce, aiAssignments, goals, approvals,
      note: 'Position records are organizational definitions. They do not represent hired employees or deployed AI agents.' });
  }));

  r.get('/group/workforce', requirePermission('workforce.read'), wrap(async (_req, res) => {
    const q = await db.query(`SELECT w.id, w.display_name, w.worker_type, w.provider, w.model_name, w.status,
      p.title AS position_title, d.name AS department_name, d.department_scope
      FROM workforce_profiles w LEFT JOIN job_positions p ON p.id = w.position_id
      LEFT JOIN org_departments d ON d.id = p.department_id ORDER BY w.created_at DESC`);
    res.json({ workforce: q.rows });
  }));

  const createWorker = z.object({
    displayName: z.string().trim().min(2).max(120),
    workerType: z.enum(['human', 'ai']),
    positionId: z.number().int().positive().nullable().optional(),
    userId: z.string().uuid().nullable().optional(),
    provider: z.string().trim().min(2).max(80).nullable().optional(),
    modelName: z.string().trim().min(2).max(120).nullable().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  }).strict();
  r.post('/group/workforce', requirePermission('workforce.manage'), wrap(async (req, res) => {
    const p = createWorker.safeParse(req.body);
    if (!p.success) return void res.status(400).json({ error: p.error.issues[0]?.message ?? 'Invalid workforce profile.' });
    const d = p.data;
    if (d.workerType === 'ai' && !d.provider) return void res.status(400).json({ error: 'Choose an AI provider for an AI workforce profile.' });
    if (d.workerType === 'human' && (d.provider || d.modelName)) return void res.status(400).json({ error: 'Human profiles cannot have AI provider or model fields.' });
    if (d.positionId && !(await db.query('SELECT 1 FROM job_positions WHERE id = $1 AND is_active', [d.positionId])).rows.length)
      return void res.status(400).json({ error: 'Choose an active job position.' });
    if (d.userId && !(await db.query(`SELECT 1 FROM users WHERE id = $1 AND user_type = 'internal' AND is_active`, [d.userId])).rows.length)
      return void res.status(400).json({ error: 'Choose an active internal user.' });
    if (d.workerType === 'ai' && d.userId) return void res.status(400).json({ error: 'AI profiles cannot be linked to a human login.' });
    const created = await db.query(`INSERT INTO workforce_profiles
      (user_id, position_id, worker_type, display_name, provider, model_name, status, notes)
      VALUES ($1,$2,$3,$4,$5,$6,'planned',$7) RETURNING id`,
      [d.userId ?? null, d.positionId ?? null, d.workerType, d.displayName, d.workerType === 'ai' ? d.provider ?? null : null,
        d.workerType === 'ai' ? d.modelName ?? null : null, d.notes ?? null]);
    const id = Number(created.rows[0].id);
    await audit(db, { userId: req.auth!.user.id, action: 'group.workforce_profile_created', entity: 'workforce_profile', entityId: String(id), ip: req.ip, meta: { workerType: d.workerType, positionId: d.positionId ?? null } });
    res.status(201).json({ id, status: 'planned', note: 'Profile created in planned status. Activate only after access, owner and approval controls are configured.' });
  }));



  r.get('/group/assignments', requirePermission('group_reports.read'), wrap(async (_req, res) => {
    const q = await db.query(`SELECT a.id, a.assignment_name, a.instruction_version, a.allowed_actions, a.restricted_actions, a.status,
      w.display_name AS worker_name, w.provider, b.name AS business_unit_name, d.name AS department_name
      FROM ai_worker_assignments a JOIN workforce_profiles w ON w.id = a.workforce_profile_id
      LEFT JOIN business_units b ON b.id = a.business_unit_id LEFT JOIN org_departments d ON d.id = a.department_id
      ORDER BY a.created_at DESC`);
    res.json({ assignments: q.rows });
  }));
  const assignmentSchema = z.object({ workforceProfileId: z.number().int().positive(), businessUnitId: z.number().int().positive().nullable().optional(),
    departmentId: z.number().int().positive().nullable().optional(), assignmentName: z.string().trim().min(2).max(150),
    instructionVersion: z.string().trim().min(1).max(30).optional(), allowedActions: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
    restrictedActions: z.array(z.string().trim().min(1).max(100)).max(30).optional() }).strict();
  r.post('/group/assignments', requirePermission('workforce.manage'), wrap(async (req, res) => {
    const parsed = assignmentSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid assignment.' });
    const d = parsed.data;
    const worker = (await db.query(`SELECT id FROM workforce_profiles WHERE id=$1 AND worker_type='ai' AND status <> 'inactive'`, [d.workforceProfileId])).rows[0];
    if (!worker) return void res.status(400).json({ error: 'Choose an active AI workforce profile.' });
    if (d.businessUnitId && !(await db.query('SELECT 1 FROM business_units WHERE id=$1 AND status=\'active\'', [d.businessUnitId])).rowCount) return void res.status(400).json({ error: 'Choose an active business unit.' });
    if (d.departmentId && !(await db.query('SELECT 1 FROM org_departments WHERE id=$1 AND is_active', [d.departmentId])).rowCount) return void res.status(400).json({ error: 'Choose an active department.' });
    const q = await db.query(`INSERT INTO ai_worker_assignments (workforce_profile_id,business_unit_id,department_id,assignment_name,instruction_version,allowed_actions,restricted_actions,status)
      VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,'planned') RETURNING id`,
      [d.workforceProfileId,d.businessUnitId ?? null,d.departmentId ?? null,d.assignmentName,d.instructionVersion ?? '1.0',JSON.stringify(d.allowedActions ?? []),JSON.stringify(d.restrictedActions ?? ['spend_money','send_external_messages','publish_content','deploy_production','access_secrets'])]);
    const id = Number(q.rows[0].id);
    await audit(db, { userId: req.auth!.user.id, action: 'group.ai_assignment_created', entity: 'ai_worker_assignment', entityId: String(id), ip: req.ip });
    res.status(201).json({ id, status: 'planned', note: 'Assignment is a record only. It does not connect or launch an AI agent.' });
  }));
  r.patch('/group/assignments/:id/status', requirePermission('workforce.manage'), wrap(async (req, res) => {
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    const parsed = z.object({ status: z.enum(['planned','active','paused','retired']) }).strict().safeParse(req.body);
    if (!id.success || !parsed.success) return void res.status(400).json({ error: 'Invalid assignment update.' });
    const q = await db.query(`UPDATE ai_worker_assignments SET status=$1, approved_by=CASE WHEN $1='active' THEN $2 ELSE approved_by END,
      approved_at=CASE WHEN $1='active' THEN now() ELSE approved_at END, updated_at=now() WHERE id=$3 RETURNING id`,
      [parsed.data.status,req.auth!.user.id,id.data]);
    if (!q.rowCount) return void res.status(404).json({ error: 'Assignment not found.' });
    await audit(db, { userId: req.auth!.user.id, action: `group.ai_assignment_${parsed.data.status}`, entity: 'ai_worker_assignment', entityId: String(id.data), ip: req.ip });
    res.json({ ok: true, status: parsed.data.status, note: 'Only the assignment record changed; no external agent was launched.' });
  }));

  // Strategic goals: founder-authorized creation and updates only.
  r.get('/group/goals', requirePermission('group_reports.read'), wrap(async (_req, res) => {
    const q = await db.query(`SELECT g.id, g.title, g.description, g.metric_key, g.target_value, g.current_value,
      g.unit_label, g.starts_on, g.due_on, g.status, b.name AS business_unit_name,
      d.name AS department_name, w.display_name AS owner_name
      FROM strategic_goals g LEFT JOIN business_units b ON b.id = g.business_unit_id
      LEFT JOIN org_departments d ON d.id = g.department_id
      LEFT JOIN workforce_profiles w ON w.id = g.owner_profile_id
      ORDER BY CASE g.status WHEN 'active' THEN 0 WHEN 'at_risk' THEN 1 WHEN 'planned' THEN 2 ELSE 3 END, g.due_on NULLS LAST, g.id DESC`);
    res.json({ goals: q.rows });
  }));
  const goalSchema = z.object({
    title: z.string().trim().min(3).max(180), description: z.string().trim().max(4000).nullable().optional(),
    businessUnitId: z.number().int().positive().nullable().optional(), departmentId: z.number().int().positive().nullable().optional(),
    metricKey: z.string().trim().max(80).nullable().optional(), targetValue: z.number().finite().nullable().optional(),
    currentValue: z.number().finite().nullable().optional(), unitLabel: z.string().trim().max(40).nullable().optional(),
    startsOn: z.string().date().nullable().optional(), dueOn: z.string().date().nullable().optional(),
    ownerProfileId: z.number().int().positive().nullable().optional(), status: z.enum(['planned','active','at_risk','completed','cancelled']).optional()
  }).strict();
  r.post('/group/goals', requirePermission('goals.manage'), wrap(async (req, res) => {
    const parsed = goalSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid goal.' });
    const d = parsed.data;
    if (d.startsOn && d.dueOn && d.dueOn < d.startsOn) return void res.status(400).json({ error: 'Due date cannot be before the start date.' });
    const q = await db.query(`INSERT INTO strategic_goals
      (business_unit_id, department_id, title, description, metric_key, target_value, current_value, unit_label, starts_on, due_on, status, owner_profile_id, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [d.businessUnitId ?? null,d.departmentId ?? null,d.title,d.description ?? null,d.metricKey ?? null,d.targetValue ?? null,d.currentValue ?? null,d.unitLabel ?? null,d.startsOn ?? null,d.dueOn ?? null,d.status ?? 'planned',d.ownerProfileId ?? null,req.auth!.user.id]);
    const id = Number(q.rows[0].id);
    await audit(db, { userId: req.auth!.user.id, action: 'group.goal_created', entity: 'strategic_goal', entityId: String(id), ip: req.ip });
    res.status(201).json({ id });
  }));
  r.patch('/group/goals/:id', requirePermission('goals.manage'), wrap(async (req, res) => {
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    const parsed = z.object({ status: z.enum(['planned','active','at_risk','completed','cancelled']).optional(), currentValue: z.number().finite().nullable().optional(), description: z.string().trim().max(4000).nullable().optional() }).strict().safeParse(req.body);
    if (!id.success || !parsed.success || !Object.keys(parsed.data).length) return void res.status(400).json({ error: 'Invalid goal update.' });
    const d = parsed.data;
    const q = await db.query(`UPDATE strategic_goals SET status = COALESCE($1,status), current_value = COALESCE($2,current_value), description = COALESCE($3,description), updated_at = now() WHERE id = $4 RETURNING id`,
      [d.status ?? null,d.currentValue ?? null,d.description ?? null,id.data]);
    if (!q.rowCount) return void res.status(404).json({ error: 'Goal not found.' });
    await audit(db, { userId: req.auth!.user.id, action: 'group.goal_updated', entity: 'strategic_goal', entityId: String(id.data), ip: req.ip });
    res.json({ ok: true });
  }));

  // Approval requests record decisions; they do not themselves perform the approved action.
  r.get('/group/approvals', requirePermission('group_reports.read'), wrap(async (_req, res) => {
    const q = await db.query(`SELECT a.id, a.request_type, a.title, a.details, a.amount_paise, a.status, a.decision_note,
      a.created_at, a.decided_at, COALESCE(u.full_name, w.display_name || ' (AI)') AS requested_by_name, b.name AS business_unit_name
      FROM approval_requests a LEFT JOIN users u ON u.id = a.requested_by LEFT JOIN workforce_profiles w ON w.id = a.ai_profile_id
      LEFT JOIN business_units b ON b.id = a.business_unit_id ORDER BY a.created_at DESC LIMIT 100`);
    res.json({ approvals: q.rows });
  }));
  const approvalSchema = z.object({ businessUnitId: z.number().int().positive().nullable().optional(),
    requestType: z.enum(['spend','external_communication','publication','production_deploy','data_access','contract','strategy','other']),
    title: z.string().trim().min(3).max(180), details: z.string().trim().min(5).max(5000), amountPaise: z.number().int().nonnegative().nullable().optional() }).strict();
  r.post('/group/approvals', requirePermission('approvals.manage'), wrap(async (req, res) => {
    const parsed = approvalSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid approval request.' });
    const d = parsed.data;
    const q = await db.query(`INSERT INTO approval_requests (business_unit_id,requested_by,request_type,title,details,amount_paise)
      VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [d.businessUnitId ?? null,req.auth!.user.id,d.requestType,d.title,d.details,d.amountPaise ?? null]);
    const id = Number(q.rows[0].id);
    await audit(db, { userId: req.auth!.user.id, action: 'group.approval_requested', entity: 'approval_request', entityId: String(id), ip: req.ip, meta: { requestType: d.requestType } });
    res.status(201).json({ id, status: 'pending' });
  }));
  r.patch('/group/approvals/:id/decision', requirePermission('approvals.manage'), wrap(async (req, res) => {
    // The founder keeps final authority: only the founder can decide, so nobody can approve their own request.
    if (!req.auth!.roles.includes('founder')) return void res.status(403).json({ error: 'Only the founder can approve or reject requests.' });
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    const parsed = z.object({ decision: z.enum(['approved','rejected']), note: z.string().trim().max(2000).nullable().optional() }).strict().safeParse(req.body);
    if (!id.success || !parsed.success) return void res.status(400).json({ error: 'Invalid approval decision.' });
    const q = await db.query(`UPDATE approval_requests SET status=$1, decision_note=$2, decided_by=$3, decided_at=now(), updated_at=now()
      WHERE id=$4 AND status='pending' RETURNING id`, [parsed.data.decision,parsed.data.note ?? null,req.auth!.user.id,id.data]);
    if (!q.rowCount) return void res.status(409).json({ error: 'Approval request not found or already decided.' });
    await audit(db, { userId: req.auth!.user.id, action: `group.approval_${parsed.data.decision}`, entity: 'approval_request', entityId: String(id.data), ip: req.ip });
    res.json({ ok: true, status: parsed.data.decision, note: 'Decision recorded. Carry out the underlying action separately after all required checks.' });
  }));

  return r;
}
