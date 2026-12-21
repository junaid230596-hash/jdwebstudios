import { describe, expect, it, vi } from 'vitest';
import { resendSender } from '../src/mailer.js';

describe('Resend sender', () => {
  const c = { RESEND_API_KEY: 're_test', MAIL_FROM: 'noreply@example.com' };
  it('is off unless both settings exist', () => expect(resendSender({ RESEND_API_KEY: 'x' })).toBeNull());
  it('posts the message and reports a refusal without its content', async () => {
    const post = vi.fn().mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, status: 429 });
    const s = resendSender(c, post as never)!;
    await s.send('a@example.com', 'Hi', 'secret-link');
    expect(JSON.parse(post.mock.calls[0][1].body)).toMatchObject({ from: c.MAIL_FROM, to: ['a@example.com'] });
    await expect(s.send('a@example.com', 'Hi', 'secret-link')).rejects.toThrow('HTTP 429');
  });
});
