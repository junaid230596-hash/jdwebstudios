import { describe, it, expect } from 'vitest';
import { computeInvoice, parseMoney, parseQuantity } from '../src/admin/money.js';

describe('money helpers (integer paise)', () => {
  it('parses rupee amounts exactly', () => {
    expect(parseMoney('199.99')).toBe(19999);
    expect(parseMoney(25000)).toBe(2500000);
    expect(parseMoney('0.1')).toBe(10);
    expect(parseMoney('10.')).toBeNull();
    expect(parseMoney('1.234')).toBeNull();
    expect(parseMoney('-5')).toBeNull();
    expect(parseMoney('1e3')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney(null)).toBeNull();
  });
  it('parses quantities in hundredths with limits', () => {
    expect(parseQuantity('2.5')).toBe(250);
    expect(parseQuantity(1)).toBe(100);
    expect(parseQuantity('0')).toBeNull();
    expect(parseQuantity('1000.01')).toBeNull();
    expect(parseQuantity('-1')).toBeNull();
  });
  it('computes line totals, discount, and tax with half-up rounding', () => {
    const t = computeInvoice([{ quantityX100: 250, unitPaise: 19999 }], 1000, 1800);
    expect(t).toEqual({ lines: [49998], subtotal: 49998, discount: 1000, tax: 8820, total: 57818 });
  });
  it('has no tax when no rate is set, and rejects a discount above the subtotal', () => {
    expect(computeInvoice([{ quantityX100: 100, unitPaise: 50000 }], 0, null)).toMatchObject({ tax: 0, total: 50000 });
    expect(computeInvoice([{ quantityX100: 100, unitPaise: 5000 }], 5001, null)).toHaveProperty('error');
  });
});
