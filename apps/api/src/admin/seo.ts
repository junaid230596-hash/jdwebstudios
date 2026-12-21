import { Router } from 'express';
import type { Db } from '../db.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { SEO_PAGES } from './seo-pages.js';

/** Each page's current search settings and sitemap status, with warnings for combinations that can hurt indexing. */
export function seoRouter(db: Db) {
  const r = Router();
  r.get('/seo/pages', requirePermission('content.manage'), wrap(async (_req, res) => {
    const c = (await db.query(`SELECT draft, published FROM site_content WHERE key = 'seo'`)).rows[0];
    const live = (c?.published?.pages ?? {}) as Record<string, any>;
    res.json({ pages: SEO_PAGES.map((p) => {
      const noindex = /noindex/i.test(p.robots); const warnings: string[] = [];
      if (noindex && p.inSitemap) warnings.push('Marked noindex but listed in the sitemap.');
      if (!noindex && !p.inSitemap) warnings.push('Indexable but not in the sitemap.');
      if (!p.description) warnings.push('No search description.'); if (p.title.length > 70) warnings.push('Title is longer than 70 characters.');
      return { ...p, indexing: noindex ? 'Hidden from search' : 'Open to search', locked: noindex ? 'Concept and demo pages stay hidden from search.' : p.inSitemap ? 'This page is in the sitemap, so it always stays open to search.' : '', overridden: !!live[p.file], warnings };
    }) });
  }));
  return r;
}
