import nodemailer from 'nodemailer';

export interface Mailer { sendPasswordReset(to: string, link: string): Promise<void> }
export interface Sender { send(to: string, subject: string, text: string): Promise<void> }
/** Development only: prints the link in the terminal. */
export const consoleMailer: Mailer = { async sendPasswordReset(to, link) { console.log(`[dev mail] password reset for ${to}: ${link}`); } };
/** Used when no email settings exist. Never logs the link. */
export const disabledMailer: Mailer = { async sendPasswordReset() { console.warn('Password reset requested but no email provider is configured.'); } };

/** SMTP over TLS (Gmail by default). Returns null until both SMTP_USER and SMTP_PASS are set. */
export function smtpSender(c: { SMTP_HOST: string; SMTP_PORT: number; SMTP_USER?: string; SMTP_PASS?: string }): Sender | null {
  if (!c.SMTP_USER || !c.SMTP_PASS) return null;
  const t = nodemailer.createTransport({ host: c.SMTP_HOST, port: c.SMTP_PORT, secure: c.SMTP_PORT === 465, requireTLS: true,
    auth: { user: c.SMTP_USER, pass: c.SMTP_PASS.replace(/\s/g, '') }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });
  return { async send(to, subject, text) { await t.sendMail({ from: { name: 'JD Web Studios', address: c.SMTP_USER! }, to, subject, text }); } };
}

/** Sends in the background, so response time and errors never reveal whether an account exists. */
export const resetMailer = (s: Sender): Mailer => ({
  async sendPasswordReset(to, link) {
    void s.send(to, 'Reset your password', `Use this link to set a new password. It works once and expires in 1 hour.\n\n${link}\n\nIf you did not ask for this, ignore this email.`)
      .catch((e) => console.error('password reset email failed:', (e as Error).message));
  },
});

/** Resend over HTTPS, so it also works on hosts that block SMTP ports. Returns null until both settings exist. */
export function resendSender(c: { RESEND_API_KEY?: string; MAIL_FROM?: string }, post: typeof fetch = fetch): Sender | null {
  if (!c.RESEND_API_KEY || !c.MAIL_FROM) return null;
  return { async send(to, subject, text) {
    const res = await post('https://api.resend.com/emails', { method: 'POST', signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${c.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: c.MAIL_FROM, to: [to], subject, text }) });
    if (!res.ok) throw new Error(`Resend refused the email (HTTP ${res.status})`); // never log the message: it may hold a reset link
  } };
}
