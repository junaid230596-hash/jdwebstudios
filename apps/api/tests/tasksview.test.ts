import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { addUser, setup } from './helpers.js';

async function world() {
  const w = await setup(1000, 1000, { globalLimit: 100000 });
  const boss = await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] }); const sales = await addUser(w.db, { email: 'pm@example.com', roles: ['project_member'] }); await addUser(w.db, { email: 'sales@example.com', roles: ['sales'] });
  await addUser(w.db, { email: 'client@example.com', userType: 'client' }); await addUser(w.db, { email: 'norole@example.com', roles: [] });
  const as = async (e: string) => (await w.login(`${e}@example.com`)).a; const uid = (u: any) => (typeof u === 'string' ? u : u.id);
  const c = (await w.db.query(`INSERT INTO clients (name) VALUES ('Acme') RETURNING id`)).rows[0].id;
  const proj = async (name: string, archived = false) => (await w.db.query(`INSERT INTO projects (client_id, name, archived_at) VALUES ($1,$2,$3) RETURNING id`, [c, name, archived ? new Date() : null])).rows[0].id;
  const task = async (p: number, title: string, o: { status?: string; priority?: string; assignee?: string | null; due?: string | null } = {}) =>
    (await w.db.query(`INSERT INTO tasks (project_id, title, status, priority, assignee_id, due_date) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [p, title, o.status ?? 'todo', o.priority ?? 'medium', o.assignee ?? null, o.due ?? null])).rows[0].id;
  return { ...w, bossA: await as('boss'), salesA: await as('pm'), noProjects: await as('sales'), client: await as('client'), norole: await as('norole'), bossId: uid(boss), salesId: uid(sales), proj, task };
}
const day = (n: number) => new Date(Date.now() + 5.5 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);

describe('company-wide tasks view', () => {
  it('needs sign-in and projects.read; clients and role-less users are refused', async () => {
    const { app, bossA, salesA, noProjects, client, norole } = await world();
    expect((await request(app).get('/api/admin/tasks/overview')).status).toBe(401); expect((await client.get('/api/admin/tasks/overview')).status).toBe(403); expect((await norole.get('/api/admin/tasks/overview')).status).toBe(403); expect((await noProjects.get('/api/admin/tasks/overview')).status).toBe(403);
    expect((await bossA.get('/api/admin/tasks/overview')).status).toBe(200); expect((await salesA.get('/api/admin/tasks/overview')).status).toBe(200);
  });
  it('shows tasks from every active project, hides archived projects, and orders overdue and high priority first', async () => {
    const { bossA, proj, task } = await world(); const a = await proj('Site A'); const b = await proj('Site B'); const old = await proj('Old', true);
    await task(a, 'Later low', { priority: 'low', due: day(20) }); await task(b, 'Overdue medium', { due: day(-3) }); await task(a, 'High soon', { priority: 'high', due: day(2) }); await task(a, 'Finished', { status: 'done' }); await task(old, 'Hidden');
    const r = (await bossA.get('/api/admin/tasks/overview')).body; expect(r.tasks.map((t: any) => t.title)).toEqual(['Overdue medium', 'High soon', 'Later low', 'Finished']);
    expect(r.tasks[0]).toMatchObject({ overdue: true, projectName: 'Site B', clientName: 'Acme' }); expect(r.tasks[3].overdue).toBe(false);
  });
  it('filters by status, priority, assignee, project, overdue and search, and treats % literally', async () => {
    const { bossA, bossId, salesId, proj, task } = await world(); const a = await proj('Project A'); const b = await proj('Project B');
    await task(a, 'Alpha thing', { assignee: bossId, priority: 'high' }); await task(a, 'Beta thing', { assignee: salesId, status: 'in_progress', due: day(-1) }); await task(b, 'Gamma', { status: 'done' }); await task(b, '100% done list');
    const q = async (s: string) => (await bossA.get(`/api/admin/tasks/overview?${s}`)).body.tasks.map((t: any) => t.title).sort();
    expect(await q('status=open')).toEqual(['100% done list', 'Alpha thing', 'Beta thing']); expect(await q('status=done')).toEqual(['Gamma']); expect(await q('priority=high')).toEqual(['Alpha thing']);
    expect(await q('assignee=me')).toEqual(['Alpha thing']); expect(await q(`assignee=${salesId}`)).toEqual(['Beta thing']); expect(await q('assignee=none')).toEqual(['100% done list', 'Gamma']);
    expect(await q(`projectId=${b}`)).toEqual(['100% done list', 'Gamma']); expect(await q('overdue=1')).toEqual(['Beta thing']); expect(await q('q=alp')).toEqual(['Alpha thing']); expect(await q('q=%25')).toEqual(['100% done list']);
    expect((await bossA.get('/api/admin/tasks/overview?status=banana')).status).toBe(400); expect((await bossA.get('/api/admin/tasks/overview?assignee=not-a-uuid')).status).toBe(400);
  });
  it('gives company totals that ignore filters, and workload per person from real open tasks', async () => {
    const { bossA, bossId, salesId, proj, task } = await world(); const a = await proj('Project A');
    await task(a, 't1', { assignee: bossId, due: day(-2) }); await task(a, 't2', { assignee: bossId, due: day(3) }); await task(a, 't3', { assignee: salesId }); await task(a, 't4', { status: 'done', assignee: salesId }); await task(a, 't5'); await task(a, 't6', { due: day(30) });
    const r = (await bossA.get('/api/admin/tasks/overview?status=done')).body; expect(r.tasks).toHaveLength(1);
    expect(r.summary).toMatchObject({ open: 5, done: 1, overdue: 1, dueThisWeek: 1, unassigned: 2 });
    expect(r.workload.map((w: any) => [w.open, w.overdue])).toEqual([[2, 1], [1, 0]]); expect(r.workload.some((w: any) => w.open === 0)).toBe(false);
  });
});
