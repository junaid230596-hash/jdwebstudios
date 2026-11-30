export interface Mailer { sendPasswordReset(to: string, link: string): Promise<void> }
/** Development only: prints the link in the terminal. */
export const consoleMailer: Mailer = { async sendPasswordReset(to, link) { console.log(`[dev mail] password reset for ${to}: ${link}`); } };
/** Production default until an email provider is configured. Never logs the link. */
export const disabledMailer: Mailer = { async sendPasswordReset() { console.warn('Password reset requested but no email provider is configured.'); } };
