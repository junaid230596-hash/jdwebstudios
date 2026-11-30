import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import type { LeadInput, LeadRepository } from '../src/leads.js';

const valid = { name: 'Asha Mehta', email: 'Asha@Example.com', phone: '+91 98765 43210', service: 'Business website',
  message: 'I need a website for my shop.', source: 'contact-page', consent: true };

function memRepo() {
  const rows: LeadInput[] = [];
  const repo: LeadRepository = { async create(l) { rows.push(l); return { id: rows.length }; } };
  return { rows, repo };
}

describe('POST /api/leads', () => {
  it('stores a valid lead and normalises email', async () => {
    const { rows, repo } = memRepo();
    const res = await request(createApp({ leadRepo: repo })).post('/api/leads').send(valid);
    expect(res.status).toBe(201);
    expect(rows).toHaveLength(1);
    expect(rows[0].email).toBe('asha@example.com');
  });
  it('rejects invalid input server-side with field errors', async () => {
    const { rows, repo } = memRepo();
    const res = await request(createApp({ leadRepo: repo })).post('/api/leads').send({ ...valid, email: 'nope', message: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('email');
    expect(res.body.fields).toHaveProperty('message');
    expect(rows).toHaveLength(0);
  });
  it('requires consent', async () => {
    const { repo } = memRepo();
    const res = await request(createApp({ leadRepo: repo })).post('/api/leads').send({ ...valid, consent: false });
    expect(res.status).toBe(400);
  });
  it('silently drops honeypot submissions without storing', async () => {
    const { rows, repo } = memRepo();
    const res = await request(createApp({ leadRepo: repo })).post('/api/leads').send({ ...valid, website: 'http://spam.test' });
    expect(res.status).toBe(201);
    expect(rows).toHaveLength(0);
  });
  it('rate limits repeated submissions', async () => {
    const { repo } = memRepo();
    const app = createApp({ leadRepo: repo, leadLimit: 2 });
    await request(app).post('/api/leads').send(valid);
    await request(app).post('/api/leads').send(valid);
    const res = await request(app).post('/api/leads').send(valid);
    expect(res.status).toBe(429);
  });
  it('returns 503 when no database is configured', async () => {
    const res = await request(createApp()).post('/api/leads').send(valid);
    expect(res.status).toBe(503);
  });
  it('hides internal errors', async () => {
    const repo: LeadRepository = { async create() { throw new Error('password=secret db host'); } };
    const res = await request(createApp({ leadRepo: repo })).post('/api/leads').send(valid);
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });
});
