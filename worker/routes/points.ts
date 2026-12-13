import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { Points } from "../../shared/schemas";
import type { AppEnv } from "../app";
import { type Db, getDb } from "../db/client";
import { logs } from "../db/schema";
import { requireAuth } from "../middleware/auth";

export async function loadPoints(db: Db, userId: string): Promise<Points> {
  const [row] = await db
    .select({ earned: sql<number>`coalesce(sum(${logs.points}), 0)` })
    .from(logs)
    .where(eq(logs.userId, userId));
  const earned = Number(row?.earned ?? 0);
  const spent = 0; // resgates entram na fase 5
  return { earned, spent, balance: earned - spent };
}

export const pointsRoute = new Hono<AppEnv>().use(requireAuth).get("/", async (c) => {
  return c.json(await loadPoints(getDb(c.env.DB), c.var.user.id));
});
