import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { matchStep, totpAt } from '../src/auth/totp.js';
import { addUser, makeDb, ORIGIN, PASSWORD } from './helpers.js';

describe('two-factor sign-in', () => {
  it('matches the RFC 6238 test value', () => {
    expect(totpAt('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 1)).toBe('287082');
    expect(matchStep('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', '287082', 59_000)).toBe(1);
  });
  it('asks for a code once enabled, and accepts each recovery code only once', async () => {
    const db = await makeDb(); const app = createApp({ db, loginLimit: 50 });
    await addUser(db, { email: 'f@example.com', roles: ['founder'] });
    const a = request.agent(app);
    const post = (path: string, body: object) => a.post(`/api/auth/${path}`).set('Origin', ORIGIN).send(body);
    const login = (code?: string) => post('login', { email: 'f@example.com', password: PASSWORD, code });
    await login();
    const { secret } = (await post('2fa/setup', { password: PASSWORD })).body;
    const enabled = await post('2fa/enable', { code: totpAt(secret, Math.floor(Date.now() / 30_000)) });
    expect(enabled.body.recoveryCodes).toHaveLength(8);
    const asked = await login();
    expect(asked.body.twoFactorRequired).toBe(true);
    expect(asked.headers['set-cookie']).toBeUndefined();
    const rec = enabled.body.recoveryCodes[0];
    expect((await login(rec)).body.user).toBeDefined();
    expect((await login(rec)).status).toBe(401);
  });
});
