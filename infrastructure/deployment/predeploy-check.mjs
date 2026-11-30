#!/usr/bin/env node
// Checks that must pass before deploying. Run after building with the production VITE_API_URL:
//   VITE_API_URL=https://api.jdwebstudios.com npm run build && node infrastructure/deployment/predeploy-check.mjs
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const results = []; const check = (name, problems) => results.push({ name, problems });
const sh = (c) => execSync(c, { cwd: root, encoding: 'utf8' });
const tracked = sh('git ls-files').split('\n').filter(Boolean);
const apps = ['company-website', 'central-admin', 'client-portal'];

check('No .env files are committed (only .env.example files)', tracked.filter((f) => /(^|\/)\.env(\..+)?$/.test(f) && !f.endsWith('.example')).map((f) => `tracked: ${f}`));

const unpinned = [];
for (const f of tracked.filter((f) => f.endsWith('package.json'))) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
  for (const sect of ['dependencies', 'devDependencies']) for (const [n, v] of Object.entries(pkg[sect] ?? {})) if (!/^\d+\.\d+\.\d+$/.test(v) && !String(v).startsWith('workspace:')) unpinned.push(`${f}: ${n}@${v}`);
}
check('Every dependency is pinned to an exact version', unpinned);
check('package-lock.json is committed', tracked.includes('package-lock.json') ? [] : ['missing']);

const secretPatterns = [[/postgres(ql)?:\/\/[^\s:@/]+:[^\s@/]+@/i, 'database URL with a password'], [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'], [/AKIA[0-9A-Z]{16}/, 'AWS access key'], [/\bsk_(live|test)_[0-9a-zA-Z]{16,}/, 'payment secret key'], [/\bjdw_[0-9a-f]{10}_[A-Za-z0-9_-]{30,}/, 'product reporting key'], [/\bghp_[0-9A-Za-z]{30,}/, 'GitHub token']];
const found = [];
for (const f of tracked) {
  if (/\.(png|jpg|ico|woff2?|lock)$/.test(f) || f === 'package-lock.json') continue;
  const text = fs.readFileSync(path.join(root, f), 'utf8');
  for (const line of text.split('\n')) for (const [re, what] of secretPatterns) if (re.test(line) && !/example|@db\.|u:p@|localhost|127\.0\.0\.1|\bdemo\b/i.test(line)) found.push(`${f}: looks like a ${what}`);
}
check('No secrets found in committed files', found);

const migs = tracked.filter((f) => /^database\/migrations\/\d+_.*\.sql$/.test(f)).map((f) => Number(path.basename(f).split('_')[0])).sort((a, b) => a - b);
check('Database migrations are numbered with no gaps', migs.every((n, i) => n === i + 1) ? [] : [`found ${migs.join(', ')}`]);

const cfg = [];
for (const a of apps) {
  const h = path.join(root, 'apps', a, 'public', '_headers'); const v = path.join(root, 'apps', a, 'vercel.json');
  if (!fs.existsSync(h) || !fs.existsSync(v)) { cfg.push(`${a}: hosting config missing (run generate-static-config.mjs)`); continue; }
  const text = fs.readFileSync(h, 'utf8');
  if (/localhost|127\.0\.0\.1/.test(text)) cfg.push(`${a}: _headers still points at a local API (regenerate with the production API_ORIGIN)`);
  if (!/connect-src 'self' https:\/\//.test(text)) cfg.push(`${a}: Content-Security-Policy has no https API origin`);
  if (!/Strict-Transport-Security/.test(text)) cfg.push(`${a}: no HSTS header`);
}
check('Hosting headers are generated for production (HTTPS API origin, CSP, HSTS)', cfg);

const dist = [];
for (const a of apps) {
  const d = path.join(root, 'apps', a, 'dist');
  if (!fs.existsSync(d)) { dist.push(`${a}: not built yet`); continue; }
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  for (const f of walk(d)) {
    if (f.endsWith('.map')) dist.push(`${a}: source map shipped (${path.basename(f)})`);
    if (/\.(js|css|html)$/.test(f)) {
      const t = fs.readFileSync(f, 'utf8');
      if (/localhost:\d{4}/.test(t)) dist.push(`${a}: ${path.basename(f)} contains a localhost address (build without VITE_API_URL?)`);
      for (const [re, what] of secretPatterns) if (re.test(t)) dist.push(`${a}: ${path.basename(f)} contains a ${what}`);
      if (/DATABASE_URL|SESSION_SECRET/.test(t)) dist.push(`${a}: ${path.basename(f)} mentions a server setting`);
    }
  }
  const js = walk(d).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(f, 'utf8')).join('');
  if (!/https:\/\/api\.[a-z0-9.-]+/.test(js) && a !== 'company-website') dist.push(`${a}: no https API address baked into the build (set VITE_API_URL)`);
}
check('Built apps contain no local addresses, source maps or secrets, and point at the https API', dist);

let failed = 0;
for (const r of results) { const ok = r.problems.length === 0; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${r.name}`); for (const p of r.problems.slice(0, 8)) console.log(`        - ${p}`); }
console.log(failed ? `\n${failed} check(s) failed.` : '\nAll pre-deploy checks passed.'); process.exit(failed ? 1 : 0);
