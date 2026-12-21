import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { decrypt, encryptionKey } from '../lm/crypto.js';

const SYSTEM = `You help write blog posts for JD Web Studios, a web design and development agency in Udaipur, Rajasthan, India that builds websites, web applications and SaaS products for small businesses.
Write clear, practical, friendly English for business owners. Use Markdown with ## and ### headings only (never #).
Never invent statistics, prices, client names, awards or quotes. If a fact needs checking, write [CHECK] after it. Do not mention that you are an AI.`;
const TASKS = {
  ideas: (t: string) => `Suggest 8 blog post ideas about: ${t}. For each give a working title and one sentence on the angle. Numbered list.`,
  outline: (t: string) => `Write an outline (title, then ## headings with one line each describing what the section covers) for a blog post about: ${t}`,
  draft: (t: string) => `Write a first draft of a blog post of about 700 words on this topic or outline:\n\n${t}`,
  edit: (t: string) => `Improve the clarity, grammar and flow of this text. Keep the meaning, the facts and the Markdown formatting. Return only the improved text:\n\n${t}`,
  seo: (t: string) => `For this blog post, write: a search title of at most 60 characters, a search description of at most 155 characters, and a 2 sentence excerpt. Format exactly as:\nTitle: ...\nDescription: ...\nExcerpt: ...\n\n${t}`,
} as const;
const body = z.object({ task: z.enum(['ideas', 'outline', 'draft', 'edit', 'seo']), text: z.string().trim().min(3, 'Give a topic or some text.').max(12000) });

export async function askClaude(db: Db, task: keyof typeof TASKS, text: string, post: typeof fetch = fetch): Promise<{ ok: true; text: string } | { ok: false; status: number; error: string }> {
  const p = (await db.query(`SELECT enabled, default_model, api_key_enc FROM ai_provider_settings WHERE provider = 'anthropic'`)).rows[0]; const key = encryptionKey();
  if (!p?.enabled || !p.api_key_enc || !p.default_model || !key) return { ok: false, status: 409, error: 'Turn on Anthropic under AI providers, with a saved key and a default model, to use the writing assistant.' };
  try {
    const r = await post('https://api.anthropic.com/v1/messages', { method: 'POST', signal: AbortSignal.timeout(90_000),
      headers: { 'x-api-key': decrypt(p.api_key_enc, key), 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: p.default_model, max_tokens: 2000, system: SYSTEM, messages: [{ role: 'user', content: TASKS[task](text) }] }) });
    if (!r.ok) return { ok: false, status: 502, error: `The AI provider refused the request (HTTP ${r.status}). Check the key and model under AI providers.` };
    const j: any = await r.json(); const out = (j.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n').trim();
    return out ? { ok: true, text: out } : { ok: false, status: 502, error: 'The AI provider returned nothing. Try again.' };
  } catch { return { ok: false, status: 502, error: 'The AI provider did not answer in time. Try again.' }; }
}

/** Suggestions only. The result is text that a person chooses to paste in; it is never saved or published by this route. */
export function blogAiRouter(db: Db) {
  const r = Router();
  r.post('/blog/ai', requirePermission('content.manage'), rateLimit({ windowMs: 3600_000, limit: 20, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => String(req.auth?.user.id ?? req.ip), message: { error: 'You have used the writing assistant 20 times this hour. Try again later.' } }),
    wrap(async (req, res) => {
      const p = body.safeParse(req.body); if (!p.success) return void res.status(400).json({ error: p.error.issues[0].message });
      const out = await askClaude(db, p.data.task, p.data.text);
      await audit(db, { userId: req.auth!.user.id, action: 'blog.ai_used', ip: req.ip, meta: { task: p.data.task, ok: out.ok } });
      if (!out.ok) return void res.status(out.status).json({ error: out.error });
      res.json({ text: out.text });
    }));
  return r;
}
