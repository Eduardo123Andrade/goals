import { sql } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../app";
import { getDb } from "../db/client";

export const health = new Hono<AppEnv>().get("/", async (c) => {
  const db = getDb(c.env.DB);
  const row = await db.get<{ now: string }>(sql`select datetime('now') as now`);
  return c.json({ ok: true, environment: c.env.ENVIRONMENT, db: { now: row?.now ?? null } });
});
