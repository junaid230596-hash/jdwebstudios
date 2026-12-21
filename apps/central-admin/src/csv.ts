/** Builds a CSV from several tables. Cells that start with = + - @ are prefixed so spreadsheets never run them as formulas. */
const flat = (o: any, p = ''): Record<string, string> => Object.entries(o ?? {}).reduce((a: Record<string, string>, [k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? { ...a, ...flat(v, `${p}${k}.`) } : { ...a, [`${p}${k}`]: Array.isArray(v) ? v.join('; ') : String(v ?? '') }), {});
const cell = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v) ? `'${v}` : v; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function toCsv(sections: { title: string; rows: any[] | undefined | null }[]): string {
  return sections.filter((s) => s.rows?.length).map((s) => { const rows = s.rows!.map((r) => flat(r)); const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    return [cell(s.title), cols.map(cell).join(','), ...rows.map((r) => cols.map((c) => cell(r[c] ?? '')).join(','))].join('\n'); }).join('\n\n');
}
export function downloadCsv(name: string, text: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; a.click(); URL.revokeObjectURL(a.href); }
