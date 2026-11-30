import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/** AES-256-GCM for webhook signing secrets. The key comes from LM_ENCRYPTION_KEY (64 hex characters) and is never stored in the database. */
export function encryptionKey(env: { NODE_ENV: string; LM_ENCRYPTION_KEY?: string } = process.env as never): Buffer | null {
  const k = env.LM_ENCRYPTION_KEY?.trim();
  if (k) return /^[0-9a-fA-F]{64}$/.test(k) ? Buffer.from(k, 'hex') : null;
  return env.NODE_ENV === 'production' ? null : createHash('sha256').update('jd-dev-only-key-not-secret').digest(); // development convenience only
}
export function encrypt(plain: string, key: Buffer): string {
  const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), ct.toString('base64')].join(':');
}
export function decrypt(blob: string, key: Buffer): string {
  const [v, iv, tag, ct] = blob.split(':');
  if (v !== 'v1' || !iv || !tag || !ct) throw new Error('bad ciphertext');
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64')); d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8');
}
