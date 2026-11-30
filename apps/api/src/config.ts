import { z } from 'zod';
import { loadDotEnv } from './env.js';

loadDotEnv(); // makes the README's "copy .env.example to .env" actually work
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().default(4000),
  PORT: z.coerce.number().optional(), // many hosts (Railway, Render) provide PORT
  DATABASE_URL: z.string().optional().default(''),
  DATABASE_SSL: z.enum(['auto', 'true', 'false']).default('auto'), // auto = on in production
  // Origins of the JD Central and client portal apps (credentialed requests). Exact match, no trailing slash.
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  // Origins of the public website (may only call the public lead form and product directory, never with cookies).
  PUBLIC_ORIGINS: z.string().default('http://localhost:5173'),
  ADMIN_URL: z.string().default('http://localhost:5174'),
  PORTAL_URL: z.string().default('http://localhost:5175'),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(10).default(120), // per visitor address, all API routes
  SESSION_HOURS: z.coerce.number().min(1).max(72).default(8),
  API_PUBLIC_URL: z.string().default('http://localhost:4000'), // shown in Lead Manager integration instructions
  LM_ENCRYPTION_KEY: z.string().optional(), // 64 hex characters (openssl rand -hex 32). Needed in production for Lead Manager webhooks.
  TRUST_PROXY: z.coerce.number().default(0),
  MIGRATIONS_DIR: z.string().optional(),
});
export const config = schema.parse(process.env);
export const listOf = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
