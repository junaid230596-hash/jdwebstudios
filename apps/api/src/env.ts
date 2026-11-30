import fs from 'node:fs';
import path from 'node:path';

/** Reads KEY=VALUE lines. Handles Windows line endings, a leading byte-order mark, quotes, comments and `export`. */
export function parseDotEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if (/^(["']).*\1$/.test(v) && v.length >= 2) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, '');   // only " #" starts a comment, so a # inside a password or URL is kept
    out[m[1]] = v;
  }
  return out;
}

/**
 * Loads the first .env found in this folder or up to three folders above (so it works whether you start the API from the project
 * root or from apps/api). Variables that are already set always win, so hosting dashboards and real environment settings are never overridden.
 * Skipped during automated tests so they always use known defaults.
 */
export function loadDotEnv(startDir = process.cwd(), env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.NODE_ENV === 'test') return null;
  let dir = startDir;
  for (let i = 0; i < 4; i++) {
    const file = path.join(dir, '.env');
    if (fs.existsSync(file)) {
      for (const [k, v] of Object.entries(parseDotEnv(fs.readFileSync(file, 'utf8')))) if (env[k] === undefined) env[k] = v;
      return file;
    }
    const up = path.dirname(dir); if (up === dir) break; dir = up;
  }
  return null;
}
