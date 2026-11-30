import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadDotEnv, parseDotEnv } from '../src/env.js';

describe('.env file reading', () => {
  it('reads plain, quoted, commented and exported lines', () => {
    const r = parseDotEnv(['# a comment', '', 'A=1', 'B = two words ', 'C="quoted # not a comment"', "D='single'", 'E=value # trailing comment', 'export F=exported', 'G=', 'H=postgres://u:p#ss@host/db?x=1', 'not a line'].join('\n'));
    expect(r).toEqual({ A: '1', B: 'two words', C: 'quoted # not a comment', D: 'single', E: 'value', F: 'exported', G: '', H: 'postgres://u:p#ss@host/db?x=1' });
  });
  it('copes with Windows line endings and a byte-order mark (Notepad)', () => {
    expect(parseDotEnv('\uFEFFDATABASE_URL=postgres://x/y\r\nAPI_PORT=4000\r\n')).toEqual({ DATABASE_URL: 'postgres://x/y', API_PORT: '4000' });
  });
  it('finds the file in a parent folder and never overrides variables that are already set', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jdws-env-')); const deep = path.join(root, 'apps', 'api'); fs.mkdirSync(deep, { recursive: true });
    fs.writeFileSync(path.join(root, '.env'), 'FROM_FILE=yes\nALREADY=from-file\n');
    const env: NodeJS.ProcessEnv = { NODE_ENV: 'development', ALREADY: 'from-real-environment' };
    expect(loadDotEnv(deep, env)).toBe(path.join(root, '.env'));
    expect(env.FROM_FILE).toBe('yes'); expect(env.ALREADY).toBe('from-real-environment');
  });
  it('does nothing when there is no file, and is skipped during tests', () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'jdws-noenv-'));
    expect(loadDotEnv(empty, { NODE_ENV: 'development' })).toBeNull();
    fs.writeFileSync(path.join(empty, '.env'), 'X=1\n'); const env: NodeJS.ProcessEnv = { NODE_ENV: 'test' };
    expect(loadDotEnv(empty, env)).toBeNull(); expect(env.X).toBeUndefined();
  });
});
