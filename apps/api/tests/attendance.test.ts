import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, addUser, setup } from './helpers.js';

const O = { Origin: ORIGIN };
async function world() {
  const w = await setup(1000, 1000, { globalLimit: 100000 });
  const boss = await addUser(w.db, { email: 'boss@example.com', roles: ['founder'] }); const sam = await addUser(w.db, { email: 'sam@example.com', roles: ['sales'] }); const pat = await addUser(w.db, { email: 'pat@example.com', roles: ['sales'] });
  await addUser(w.db, { email: 'client@example.com', userType: 'client' }); await addUser(w.db, { email: 'norole@example.com', roles: [] }); await addUser(w.db, { email: 'nolink@example.com', roles: ['sales'] });
  const idOf = (u: any) => (typeof u === 'string' ? u : u?.id);
  const prof = async (name: string, userId: string | null, status = 'active', type = 'human') => Number((await w.db.query(`INSERT INTO workforce_profiles (user_id, worker_type, display_name, status) VALUES ($1,$2,$3,$4) RETURNING id`, [userId, type, name, status])).rows[0].id);
  const as = async (e: string) => (await w.login(`${e}@example.com`)).a;
  return { ...w, idOf, prof, sam, pat, boss, bossA: await as('boss'), samA: await as('sam'), patA: await as('pat'), client: await as('client'), norole: await as('norole'), nolink: await as('nolink') };
}
const TODAY = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

describe('attendance', () => {
  it('requires sign-in and the attendance permission; clients and role-less users are refused', async () => {
    const { app, client, norole } = await world();
    expect((await request(app).get('/api/admin/attendance/me')).status).toBe(401); expect((await client.get('/api/admin/attendance/me')).status).toBe(403); expect((await norole.get('/api/admin/attendance/me')).status).toBe(403);
    expect((await norole.post('/api/admin/attendance/check-in').set(O).send({})).status).toBe(403);
  });
  it('lets a linked staff member check in and out once a day, and shows only their own records', async () => {
    const { samA, patA, db, prof, sam, pat } = await world(); const sp = await prof('Sam', (sam as any).id ?? sam); await prof('Pat', (pat as any).id ?? pat);
    expect((await samA.post('/api/admin/attendance/check-in').set(O).send({})).status).toBe(201); expect((await samA.post('/api/admin/attendance/check-in').set(O).send({})).status).toBe(409);
    expect((await samA.post('/api/admin/attendance/check-out').set(O).send({})).status).toBe(200); expect((await samA.post('/api/admin/attendance/check-out').set(O).send({})).status).toBe(409);
    const me = (await samA.get('/api/admin/attendance/me')).body; expect(me.linked).toBe(true); expect(me.records).toHaveLength(1); expect(me.records[0]).toMatchObject({ date: TODAY(), status: 'present', source: 'self' }); expect(me.records[0].checkOut).toMatch(/^\d\d:\d\d$/);
    expect((await patA.get('/api/admin/attendance/me')).body.records).toHaveLength(0); // Pat cannot see Sam's day
    expect(Number((await db.query('SELECT workforce_profile_id FROM attendance_records')).rows[0].workforce_profile_id)).toBe(sp);
    expect((await patA.get('/api/admin/attendance/person/' + sp)).status).toBe(403); expect((await patA.get('/api/admin/attendance/summary')).status).toBe(403);
  });
  it('records remote days, and explains when an account has no active workforce profile', async () => {
    const { patA, nolink, prof, pat } = await world(); await prof('Pat', (pat as any).id ?? pat);
    expect((await patA.post('/api/admin/attendance/check-in').set(O).send({ remote: true })).status).toBe(201); expect((await patA.get('/api/admin/attendance/me')).body.records[0].status).toBe('remote');
    const n = (await nolink.get('/api/admin/attendance/me')).body; expect(n.linked).toBe(false); expect(n.records).toEqual([]); expect((await nolink.post('/api/admin/attendance/check-in').set(O).send({})).status).toBe(409);
  });
  it('does not let planned, inactive or AI profiles check in', async () => {
    const { patA, db, prof, pat } = await world(); const id = await prof('Pat', (pat as any).id ?? pat, 'planned');
    expect((await patA.post('/api/admin/attendance/check-in').set(O).send({})).status).toBe(409); await db.query(`UPDATE workforce_profiles SET status = 'active' WHERE id = $1`, [id]); expect((await patA.post('/api/admin/attendance/check-in').set(O).send({})).status).toBe(201);
  });
  it('lets the founder record and correct days for anyone (even without a login), with Indian-time clock times', async () => {
    const { bossA, db, prof } = await world(); const id = await prof('Offline Person', null);
    const put = (d: string, b: object) => bossA.put(`/api/admin/attendance/person/${id}/${d}`).set(O).send(b);
    expect((await put('2026-11-10', { status: 'present', checkIn: '09:30', checkOut: '18:00', note: 'Office' })).status).toBe(200);
    let r = (await bossA.get(`/api/admin/attendance/person/${id}?month=2026-11`)).body; expect(r.records[0]).toMatchObject({ date: '2026-11-10', status: 'present', checkIn: '09:30', checkOut: '18:00', source: 'manager' });
    expect((await db.query(`SELECT check_in FROM attendance_records`)).rows[0].check_in.toISOString()).toBe('2026-11-10T04:00:00.000Z'); // 09:30 IST
    expect((await put('2026-11-10', { status: 'half_day', checkIn: '09:30', checkOut: '13:00' })).status).toBe(200); r = (await bossA.get(`/api/admin/attendance/person/${id}?month=2026-11`)).body; expect(r.records).toHaveLength(1); expect(r.records[0].status).toBe('half_day');
    expect((await put('2026-11-11', { status: 'leave' })).status).toBe(200);
    expect((await put('2026-11-12', { status: 'present', checkIn: '18:00', checkOut: '09:00' })).status).toBe(400); expect((await put('2026-11-12', { status: 'leave', checkIn: '09:00' })).status).toBe(400);
    expect((await put('2099-01-01', { status: 'present' })).status).toBe(400); expect((await put('2026-11-12', { status: 'sick' })).status).toBe(400); expect((await put('2026-11-12', { status: 'present', checkIn: '25:00' })).status).toBe(400);
    expect((await bossA.put('/api/admin/attendance/person/9999/2026-11-12').set(O).send({ status: 'present' })).status).toBe(404);
    expect((await bossA.put(`/api/admin/attendance/person/${id}/2026-11-12`).set({ Origin: 'https://evil.example' }).send({ status: 'present' })).status).toBe(403);
  });
  it('summarises a month per person from real records, excluding AI and inactive profiles', async () => {
    const { bossA, prof } = await world(); const a = await prof('Alpha', null); await prof('Robot', null, 'active', 'ai'); await prof('Gone', null, 'inactive');
    const put = (d: string, s: string) => bossA.put(`/api/admin/attendance/person/${a}/${d}`).set(O).send({ status: s });
    await put('2026-11-03', 'present'); await put('2026-11-04', 'remote'); await put('2026-11-05', 'leave'); await put('2026-11-06', 'absent'); await put('2026-11-07', 'holiday'); await put('2026-10-31', 'present'); await put('2026-12-01', 'present');
    const s = (await bossA.get('/api/admin/attendance/summary?month=2026-11')).body; expect(s.people.map((p: any) => p.name)).toEqual(['Alpha']); expect(s.people[0]).toMatchObject({ present: 2, leave: 1, absent: 1, holiday: 1, halfDay: 0 });
    expect((await bossA.get('/api/admin/attendance/summary?month=2026-13')).status).toBe(400);
  });
});
