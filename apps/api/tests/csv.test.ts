import { describe, expect, it } from 'vitest';
import { toCsv } from '../../central-admin/src/csv';

describe('report CSV', () => {
  it('flattens rows, quotes commas and neutralises spreadsheet formulas', () => {
    const csv = toCsv([{ title: 'By department', rows: [{ name: 'Web, Design', amount: 1200, nested: { a: 1 } }, { name: '=SUM(A1:A9)', amount: -5, nested: { a: 2 } }] }, { title: 'Empty', rows: [] }]);
    expect(csv).toBe(`By department\nname,amount,nested.a\n"Web, Design",1200,1\n'=SUM(A1:A9),-5,2`);
  });
});
