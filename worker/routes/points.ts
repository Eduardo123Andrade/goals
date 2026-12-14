import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { Points } from "../../shared/schemas";
import type { AppEnv } from "../app";
import { type Db, getDb } from "../db/client";
import { dayPlans, logs, redemptions } from "../db/schema";
import { requireAuth } from "../middleware/auth";

export async function loadPoints(db: Db, userId: string): Promise<Points> {
  const [row] = await db
    .select({ earned: sql<number>`coalesce(sum(${logs.points}), 0)` })
    .from(logs)
    .where(eq(logs.userId, userId));
  const [spentRow] = await db
    .select({ spent: sql<number>`coalesce(sum(${redemptions.cost}), 0)` })
    .from(redemptions)
    .where(eq(redemptions.userId, userId));
  const [dayRow] = await db
    .select({ awarded: sql<number>`coalesce(sum(${dayPlans.awarded}), 0)` })
    .from(dayPlans)
    .where(eq(dayPlans.userId, userId));
  // Pontos ganhos = registros (com bônus de metas) + bônus dos planos do dia cumpridos.
  const earned = Number(row?.earned ?? 0) + Number(dayRow?.awarded ?? 0);
  const spent = Number(spentRow?.spent ?? 0);
  return { earned, spent, balance: earned - spent };
}

export const pointsRoute = new Hono<AppEnv>().use(requireAuth).get("/", async (c) => {
  return c.json(await loadPoints(getDb(c.env.DB), c.var.user.id));
});
