import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { ORIGIN, PASSWORD, addUser, setup } from './helpers.js';
const ORIGIN_H = { Origin: ORIGIN };
import { hashPassword, verifyPassword } from '../src/auth/password.js';

describe('passwords', () => {
  it('hashes with scrypt and verifies', async () => {
    const h = await hashPassword(PASSWORD);
    expect(h.startsWith('scrypt$')).toBe(true);
    expect(h).not.toContain(PASSWORD);
    expect(await verifyPassword(PASSWORD, h)).toBe(true);
    expect(await verifyPassword('wrong-password-1', h)).toBe(false);
  });
});

describe('sign in and sessions', () => {
  it('signs in, sets an HttpOnly SameSite=Strict cookie, and /me works', async () => {
    const { db, login } = await setup();
    await addUser(db, { email: 'sales@example.com', roles: ['sales'] });
    const { a, res } = await login('Sales@Example.com');
    expect(res.status).toBe(200);
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    const me = await a.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.roles).toEqual(['sales']);
    expect(me.body.user).not.toHaveProperty('password_hash');
  });
  it('gives the same error for wrong password and unknown email', async () => {
    const { db, login } = await setup();
    await addUser(db, { email: 'a@example.com', roles: ['sales'] });
    const bad = await login('a@example.com', 'WrongPassword99');
    const unknown = await login('nobody@example.com', 'WrongPassword99');
    expect(bad.res.status).toBe(401);
    expect(unknown.res.status).toBe(401);
    expect(bad.res.body.error).toBe(unknown.res.body.error);
  });
  it('locks the account after 5 failed attempts, even for the right password', async () => {
    const { db, login } = await setup();
    await addUser(db, { email: 'lock@example.com', roles: ['sales'] });
    for (let i = 0; i < 5; i++) await login('lock@example.com', 'WrongPassword99');
    const { res } = await login('lock@example.com');
    expect(res.status).toBe(401);
  });
  it('rate limits sign-in attempts per IP', async () => {
    const { login } = await setup(3);
    for (let i = 0; i < 3; i++) await login('x@example.com', 'WrongPassword99');
    const { res } = await login('x@example.com', 'WrongPassword99');
    expect(res.status).toBe(429);
  });
  it('rejects a POST without an allowed Origin (CSRF)', async () => {
    const { app, db } = await setup();
    await addUser(db, { email: 'o@example.com', roles: ['sales'] });
    const none = await request(app).post('/api/auth/login').send({ email: 'o@example.com', password: PASSWORD });
    const evil = await request(app).post('/api/auth/login').set('Origin', 'https://evil.example').send({ email: 'o@example.com', password: PASSWORD });
    expect(none.status).toBe(403);
    expect(evil.status).toBe(403);
  });
  it('logout invalidates the session', async () => {
    const { db, login } = await setup();
    await addUser(db, { email: 'l@example.com', roles: ['sales'] });
    const { a } = await login('l@example.com');
    const out = await a.post('/api/auth/logout').set('Origin', ORIGIN);
    expect(out.status).toBe(200);
    expect((await a.get('/api/auth/me')).status).toBe(401);
  });
  it('cannot use an expired session', async () => {
    const { db, login } = await setup();
    await addUser(db, { email: 'e@example.com', roles: ['sales'] });
    const { a } = await login('e@example.com');
    await db.query(`UPDATE sessions SET expires_at = now() - interval '1 minute'`);
    expect((await a.get('/api/auth/me')).status).toBe(401);
  });
});

describe('authorization on admin routes (direct API calls)', () => {
  it('blocks unauthenticated callers', async () => {
    const { app } = await setup();
    expect((await request(app).get('/api/admin/ping')).status).toBe(401);
    expect((await request(app).get('/api/admin/users')).status).toBe(401);
    expect((await request(app).get('/api/admin/audit-logs')).status).toBe(401);
    expect((await request(app).post('/api/admin/users').set('Origin', ORIGIN).send({})).status).toBe(401);
  });
  it('lets staff in but enforces permissions per role', async () => {
    const { db, login } = await setup();
    await addUser(db, { email: 'sales@example.com', roles: ['sales'] });
    await addUser(db, { email: 'fin@example.com', roles: ['finance'] });
    const sales = (await login('sales@example.com')).a;
    expect((await sales.get('/api/admin/ping')).status).toBe(200);
    expect((await sales.get('/api/admin/users')).status).toBe(403);
    expect((await sales.get('/api/admin/audit-logs')).status).toBe(403);
    const fin = (await login('fin@example.com')).a;
    expect((await fin.get('/api/admin/users')).status).toBe(403);
  });
  it('blocks client accounts from every admin route', async () => {
    const { db, login } = await setup();
    await addUser(db, { email: 'client@example.com', userType: 'client' });
    const c = (await login('client@example.com')).a;
    expect((await c.get('/api/admin/ping')).status).toBe(403);
    expect((await c.get('/api/admin/users')).status).toBe(403);
  });
  it('blocks deactivated users and kills their sessions', async () => {
    const { db, login } = await setup();
    const id = await addUser(db, { email: 'gone@example.com', roles: ['sales'] });
    const { a } = await login('gone@example.com');
    await addUser(db, { email: 'boss@example.com', roles: ['founder'] });
    const boss = (await login('boss@example.com')).a;
    const r = await boss.patch(`/api/admin/users/${id}/active`).set('Origin', ORIGIN).send({ isActive: false });
    expect(r.status).toBe(200);
    expect((await a.get('/api/admin/ping')).status).toBe(401);
    expect((await login('gone@example.com')).res.status).toBe(401);
  });
});

describe('founder user management', () => {
  const body = { email: 'New@Example.com', fullName: 'New Person', password: 'AnotherGood123', roles: ['support'] };
  it('creates a user, hides hashes, and writes audit logs', async () => {
    const { db, login } = await setup();
    await addUser(db, { email: 'boss@example.com', roles: ['founder'] });
    const boss = (await login('boss@example.com')).a;
    expect((await boss.post('/api/admin/users').set('Origin', ORIGIN).send(body)).status).toBe(201);
    expect((await login('new@example.com', 'AnotherGood123')).res.status).toBe(200);
    const list = await boss.get('/api/admin/users');
    expect(JSON.stringify(list.body)).not.toContain('scrypt');
    expect(list.body.users.length).toBe(2);
    const logs = await boss.get('/api/admin/audit-logs');
    const actions = logs.body.logs.map((l: any) => l.action);
    expect(actions).toContain('user.created');
    expect(actions).toContain('login.success');
  });
  it('rejects weak passwords, duplicate emails, and the founder role', async () => {
    const { db, login } = await setup();
    await addUser(db, { email: 'boss@example.com', roles: ['founder'] });
    const boss = (await login('boss@example.com')).a;
    expect((await boss.post('/api/admin/users').set('Origin', ORIGIN).send({ ...body, password: 'short1' })).status).toBe(400);
    expect((await boss.post('/api/admin/users').set('Origin', ORIGIN).send({ ...body, roles: ['founder'] })).status).toBe(400);
    expect((await boss.post('/api/admin/users').set('Origin', ORIGIN).send(body)).status).toBe(201);
    expect((await boss.post('/api/admin/users').set('Origin', ORIGIN).send(body)).status).toBe(409);
  });
  it('does not let a founder deactivate themselves', async () => {
    const { db, login } = await setup();
    const id = await addUser(db, { email: 'boss@example.com', roles: ['founder'] });
    const boss = (await login('boss@example.com')).a;
    expect((await boss.patch(`/api/admin/users/${id}/active`).set('Origin', ORIGIN).send({ isActive: false })).status).toBe(400);
  });
});

describe('password change and recovery', () => {
  it('changes password, ends other sessions, and rejects the old password', async () => {
    const { db, login } = await setup();
    await addUser(db, { email: 'p@example.com', roles: ['sales'] });
    const first = (await login('p@example.com')).a;
    const second = (await login('p@example.com')).a;
    const r = await second.post('/api/auth/change-password').set('Origin', ORIGIN).send({ currentPassword: PASSWORD, newPassword: 'BrandNewPass456' });
    expect(r.status).toBe(200);
    expect((await first.get('/api/auth/me')).status).toBe(401);
    expect((await second.get('/api/auth/me')).status).toBe(200);
    expect((await login('p@example.com')).res.status).toBe(401);
    expect((await login('p@example.com', 'BrandNewPass456')).res.status).toBe(200);
  });
  it('resets a password with a single-use token and ends all sessions', async () => {
    const { db, login, agent, mails } = await setup();
    await addUser(db, { email: 'r@example.com', roles: ['sales'] });
    const old = (await login('r@example.com')).a;
    const a = agent();
    expect((await a.post('/api/auth/forgot').set('Origin', ORIGIN).send({ email: 'r@example.com' })).status).toBe(200);
    expect(mails).toHaveLength(1);
    const token = new URL(mails[0].link).searchParams.get('token')!;
    expect((await a.post('/api/auth/reset').set('Origin', ORIGIN).send({ token, newPassword: 'ResetPassword789' })).status).toBe(200);
    expect((await a.post('/api/auth/reset').set('Origin', ORIGIN).send({ token, newPassword: 'ResetPassword000' })).status).toBe(400);
    expect((await old.get('/api/auth/me')).status).toBe(401);
    expect((await login('r@example.com', 'ResetPassword789')).res.status).toBe(200);
  });
  it('does not reveal whether an email exists', async () => {
    const { agent, mails } = await setup();
    const res = await agent().post('/api/auth/forgot').set('Origin', ORIGIN).send({ email: 'nobody@example.com' });
    expect(res.status).toBe(200);
    expect(mails).toHaveLength(0);
  });
  it('rejects an expired reset token', async () => {
    const { db, agent, mails } = await setup();
    await addUser(db, { email: 'x@example.com', roles: ['sales'] });
    const a = agent();
    await a.post('/api/auth/forgot').set('Origin', ORIGIN).send({ email: 'x@example.com' });
    await db.query(`UPDATE password_reset_tokens SET expires_at = now() - interval '1 minute'`);
    const token = new URL(mails[0].link).searchParams.get('token')!;
    expect((await a.post('/api/auth/reset').set('Origin', ORIGIN).send({ token, newPassword: 'ResetPassword789' })).status).toBe(400);
  });
});

describe('database persistence and constraints', () => {
  it('seeds six roles and enforces unique emails', async () => {
    const { db } = await setup();
    expect((await db.query('SELECT count(*)::int AS n FROM roles')).rows[0].n).toBe(6);
    await addUser(db, { email: 'dup@example.com' });
    await expect(addUser(db, { email: 'dup@example.com' })).rejects.toThrow();
  });
});

describe('staff password recovery by the founder (no email needed)', () => {
  it('creates a one-time reset link for internal staff only, and ends their old sessions', async () => {
    const { db, login, agent } = await setup();
    await addUser(db, { email: 'boss@example.com', roles: ['founder'] });
    const sid = await addUser(db, { email: 'sales@example.com', roles: ['sales'] });
    await addUser(db, { email: 'client@example.com', userType: 'client' });
    const cid = (await db.query(`SELECT id FROM users WHERE email = 'client@example.com'`)).rows[0].id;
    const boss = (await login('boss@example.com')).a; const sales = (await login('sales@example.com')).a;
    expect((await sales.post(`/api/admin/users/${sid}/reset-link`).set(ORIGIN_H).send({})).status).toBe(403);       // needs users.manage
    expect((await boss.post(`/api/admin/users/${cid}/reset-link`).set(ORIGIN_H).send({})).status).toBe(404);        // client accounts use the portal tool
    expect((await boss.post('/api/admin/users/not-a-uuid/reset-link').set(ORIGIN_H).send({})).status).toBe(404);
    const r = await boss.post(`/api/admin/users/${sid}/reset-link`).set(ORIGIN_H).send({});
    expect(r.status).toBe(201); expect(r.headers['cache-control']).toBe('no-store'); expect(r.body.link).toContain('/reset-password?token=');
    const token = new URL(r.body.link).searchParams.get('token')!;
    expect((await agent().post('/api/auth/reset').set(ORIGIN_H).send({ token, newPassword: 'StaffReset12345' })).status).toBe(200);
    expect((await agent().post('/api/auth/reset').set(ORIGIN_H).send({ token, newPassword: 'StaffReset00000' })).status).toBe(400);   // single use
    expect((await sales.get('/api/auth/me')).status).toBe(401);                                                      // old session ended
    expect((await login('sales@example.com', 'StaffReset12345')).res.status).toBe(200);
    const logs = (await boss.get('/api/admin/audit-logs')).body.logs;
    expect(logs.map((l: any) => l.action)).toContain('user.reset_link_created');
    expect(logs.find((l: any) => l.action === 'login.success').user_email).toBeTruthy();
    await db.query('UPDATE users SET is_active = false WHERE id = $1', [sid]);
    expect((await boss.post(`/api/admin/users/${sid}/reset-link`).set(ORIGIN_H).send({})).status).toBe(400);        // restore first
  });
});
