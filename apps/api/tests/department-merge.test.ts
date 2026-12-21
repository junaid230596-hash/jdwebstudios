import { describe, expect, it } from 'vitest';
import { makeDb } from './helpers.js';

describe('one department list', () => {
  it('pairs every department and keeps changes in step', async () => {
    const db = await makeDb();
    const n = async (sql: string) => Number((await db.query(sql)).rows[0].n);
    expect(await n('SELECT count(*) AS n FROM divisions')).toBe(await n('SELECT count(*) AS n FROM org_departments'));
    expect(await n('SELECT count(*) AS n FROM divisions WHERE org_department_id IS NULL')).toBe(0);
    await db.query(`INSERT INTO divisions (key, name) VALUES ('academy', 'JD Academy')`);
    await db.query(`UPDATE divisions SET name = 'Academy', is_active = false WHERE key = 'academy'`);
    const o = (await db.query(`SELECT o.name, o.is_active FROM org_departments o JOIN divisions d ON d.org_department_id = o.id WHERE d.key = 'academy'`)).rows[0];
    expect(o).toEqual({ name: 'Academy', is_active: false });
  });
});
