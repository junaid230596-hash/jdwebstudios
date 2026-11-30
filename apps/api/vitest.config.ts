import { defineConfig } from 'vitest/config';
// Each test builds a fresh in-memory PostgreSQL (PGlite) and signs in several users, so allow extra time.
// PUBLIC_ORIGINS stands in for the public website so tests can prove it is treated differently from the apps.
export default defineConfig({ test: { testTimeout: 30000, hookTimeout: 30000, env: { PUBLIC_ORIGINS: 'http://localhost:5190' } } });
