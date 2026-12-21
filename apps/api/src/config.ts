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
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().default(465),
  SMTP_USER: z.string().optional(), // the Gmail address
  SMTP_PASS: z.string().optional(), // a Google App Password, not the account password
  MEDIA_LIBRARY_ENABLED: z.enum(['1', 'true', '0', 'false', '']).default('').transform((v) => v === '1' || v === 'true'),
  GA4_PROPERTY_ID: z.string().regex(/^\d{5,15}$/).optional(), // Google Analytics 4 property number
  SEARCH_CONSOLE_SITE: z.string().max(200).optional(), // for example sc-domain:jdwebstudios.com
  GOOGLE_SERVICE_ACCOUNT_JSON: z.string().optional(), // a service account key; keep it secret
  SITE_PREVIEW_TOKEN: z.string().min(24).optional(), // lets a second website build read drafts for previewing
  SITE_PREVIEW_DEPLOY_HOOK_URL: z.string().url().refine((u) => u.startsWith('https://api.vercel.com/'), 'Must be a Vercel deploy hook address.').optional(),
  SITE_PREVIEW_URL: z.string().url().startsWith('https://').optional(),
  SITE_DEPLOY_HOOK_URL: z.string().url().refine((u) => u.startsWith('https://api.vercel.com/'), 'Must be a Vercel deploy hook address.').optional(),
  RESEND_API_KEY: z.string().optional(), // when set with MAIL_FROM, Resend is used instead of SMTP
  MAIL_FROM: z.string().optional(), // e.g. JD Web Studios <noreply@jdwebstudios.com>
  TRUST_PROXY: z.coerce.number().default(0),
  MIGRATIONS_DIR: z.string().optional(),
});
export const config = schema.parse(process.env);
export const listOf = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
