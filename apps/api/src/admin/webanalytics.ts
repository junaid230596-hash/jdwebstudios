import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { requirePermission, wrap } from '../auth/middleware.js';

/** Website figures that JD Central can count for itself: enquiries and content. Visitor traffic is not available without a Google connection. */
export function webAnalyticsRouter(db: Db) {
  const r = Router();
  r.get('/site/analytics', requirePermission('content.manage'), requirePermission('leads.read'), wrap(async (req, res) => {
    const days = z.coerce.number().int().refine((n) => [30, 90, 365].includes(n)).catch(30).parse(req.query.days);
    const since = `now() - ($1::int * interval '1 day')`; const n = async (sql: string) => Number((await db.query(sql, [days])).rows[0].n);
    const total = await n(`SELECT count(*) AS n FROM leads WHERE created_at >= ${since}`);
    const converted = await n(`SELECT count(*) AS n FROM leads WHERE created_at >= ${since} AND converted_client_id IS NOT NULL`);
    const won = await n(`SELECT count(*) AS n FROM leads l JOIN pipeline_stages s ON s.id = l.stage_id WHERE l.created_at >= ${since} AND s.is_won`);
    const group = async (col: string) => (await db.query(`SELECT COALESCE(NULLIF(${col}, ''), 'Not stated') AS k, count(*) AS n FROM leads WHERE created_at >= ${since} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 12`, [days])).rows.map((x) => ({ name: x.k, count: Number(x.n) }));
    const weeks = (await db.query(`SELECT to_char(date_trunc('week', created_at AT TIME ZONE 'Asia/Kolkata'), 'DD Mon') AS w, count(*) AS n FROM leads WHERE created_at >= ${since} GROUP BY date_trunc('week', created_at AT TIME ZONE 'Asia/Kolkata') ORDER BY date_trunc('week', created_at AT TIME ZONE 'Asia/Kolkata')`, [days])).rows.map((x) => ({ week: x.w, count: Number(x.n) }));
    const one = async (sql: string) => Number((await db.query(sql)).rows[0].n);
    res.json({
      days, enquiries: { total, converted, won, conversionRate: total ? Math.round((converted / total) * 1000) / 10 : null, bySource: await group('source'), byService: await group('service_interest'), perWeek: weeks },
      content: {
        postsLive: await one(`SELECT count(*) AS n FROM blog_posts WHERE status = 'published'`), postsPublishedInPeriod: await n(`SELECT count(*) AS n FROM blog_posts WHERE status = 'published' AND published_at >= ${since}`),
        postsScheduled: await one(`SELECT count(*) AS n FROM blog_posts WHERE status = 'scheduled'`), postsDraft: await one(`SELECT count(*) AS n FROM blog_posts WHERE status = 'draft'`),
        servicesLive: await one(`SELECT count(*) AS n FROM site_items WHERE kind = 'service' AND status = 'published'`), projectsLive: await one(`SELECT count(*) AS n FROM site_items WHERE kind = 'project' AND status = 'published'`),
        testimonialsLive: await one(`SELECT count(*) AS n FROM testimonials WHERE status = 'approved'`), testimonialsWaiting: await one(`SELECT count(*) AS n FROM testimonials WHERE status = 'pending'`),
      },
      notConnected: ['Visitors and page views', 'Popular pages', 'Blog post views', 'Search performance'],
    });
  }));
  return r;
}
