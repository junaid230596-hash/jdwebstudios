/** All money is integer paise. These helpers are pure so they can be unit-tested. */
export const MAX_PAISE = 10_000_000_000; // 10 crore rupees per amount

export function parseMoney(v: unknown): number | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const s = String(v).trim();
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || 0);
}
export function parseQuantity(v: unknown): number | null { // returns hundredths
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const m = /^(\d{1,4})(?:\.(\d{1,2}))?$/.exec(String(v).trim());
  if (!m) return null;
  const q = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || 0);
  return q > 0 && q <= 100_000 ? q : null;
}
export const rupees = (paise: number | string | null | undefined) => (paise == null ? null : Number(paise) / 100);

export interface ItemIn { quantityX100: number; unitPaise: number }
export interface Totals { lines: number[]; subtotal: number; discount: number; tax: number; total: number }

/** Line total = round(quantity x unit price). Tax is on (subtotal - discount), rounded half-up. */
export function computeInvoice(items: ItemIn[], discountPaise: number, taxRateBp: number | null): Totals | { error: string } {
  const lines = items.map((i) => Math.round((i.quantityX100 * i.unitPaise) / 100));
  const subtotal = lines.reduce((a, b) => a + b, 0);
  if (discountPaise > subtotal) return { error: 'Discount cannot be more than the subtotal.' };
  const taxable = subtotal - discountPaise;
  const tax = taxRateBp ? Math.round((taxable * taxRateBp) / 10000) : 0;
  return { lines, subtotal, discount: discountPaise, tax, total: taxable + tax };
}
