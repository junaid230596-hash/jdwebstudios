import { defineConfig, type Plugin } from 'vite';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

// Every .html file in this folder is a page of the public website (multi-page build, no framework).
const pages = Object.fromEntries(
  readdirSync(__dirname).filter((f) => f.endsWith('.html')).map((f) => [f.replace(/\.html$/, ''), resolve(__dirname, f)]),
);

// Tells the contact form where the API lives (set VITE_API_URL at build time, e.g. https://api.jdwebstudios.com).
function apiBaseMeta(apiUrl: string): Plugin {
  return {
    name: 'api-base-meta',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'api-base', content: apiUrl }, injectTo: 'head' }],
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [apiBaseMeta((process.env.VITE_API_URL ?? '').replace(/\/+$/, ''))],
  // Static files keep their own /assets folder (logos, main.js), so Vite's output goes to /_assets.
  build: { assetsDir: '_assets', rollupOptions: { input: pages } },
  server: { proxy: { '/api': 'http://localhost:4000' } },
}));
