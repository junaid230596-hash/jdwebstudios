import { createHmac, randomBytes } from 'node:crypto';
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const newSecret = () => Array.from(randomBytes(32), (b) => A[b & 31]).join('');
export function totpAt(secret: string, step: number): string {
  let bits = ''; for (const c of secret) bits += A.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', key).update(msg).digest(); const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
/** Returns the matching 30 second step (one step of clock drift allowed), or null. */
export function matchStep(secret: string, code: string, now = Date.now()): number | null {
  const s = Math.floor(now / 30_000);
  return [s - 1, s, s + 1].find((x) => totpAt(secret, x) === code) ?? null;
}
