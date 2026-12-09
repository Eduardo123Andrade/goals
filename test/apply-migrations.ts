import { applyD1Migrations, env } from "cloudflare:test";

// Aplica as migrations no D1 isolado antes de cada arquivo de teste.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
