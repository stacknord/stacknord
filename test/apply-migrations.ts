import { applyD1Migrations, env } from "cloudflare:test";

// TEST_MIGRATIONS is injected via vitest.config.ts miniflare bindings.
await applyD1Migrations(env.DB, (env as any).TEST_MIGRATIONS);
