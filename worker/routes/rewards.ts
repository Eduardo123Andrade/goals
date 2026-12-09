import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { rewardCreateSchema, rewardUpdateSchema } from "../../shared/schemas";
import type { AppEnv } from "../app";
import { type Db, getDb } from "../db/client";
import { rewards } from "../db/schema";
import { ensureNotEmpty, notFound, parseBody } from "../lib/http";
import { toReward } from "../lib/serialize";
import { requireAuth } from "../middleware/auth";

export async function findOwnReward(db: Db, userId: string, id: string) {
  const row = await db.query.rewards.findFirst({ where: and(eq(rewards.id, id), eq(rewards.userId, userId)) });
  if (!row) throw notFound("Recompensa");
  return row;
}

export const rewardsRoute = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/", async (c) => {
    const db = getDb(c.env.DB);
    const rows = await db.query.rewards.findMany({
      where: eq(rewards.userId, c.var.user.id),
      orderBy: [asc(rewards.cost), asc(rewards.name)],
    });
    return c.json(rows.map(toReward));
  })
  .post("/", async (c) => {
    const data = await parseBody(c, rewardCreateSchema);
    const db = getDb(c.env.DB);
    const [row] = await db
      .insert(rewards)
      .values({ ...data, icon: data.icon ?? null, userId: c.var.user.id })
      .returning();
    if (!row) throw new Error("insert sem retorno");
    return c.json(toReward(row), 201);
  })
  .patch("/:id", async (c) => {
    const data = await parseBody(c, rewardUpdateSchema);
    ensureNotEmpty(data);
    const db = getDb(c.env.DB);
    const current = await findOwnReward(db, c.var.user.id, c.req.param("id"));
    const [row] = await db.update(rewards).set(data).where(eq(rewards.id, current.id)).returning();
    if (!row) throw notFound("Recompensa");
    return c.json(toReward(row));
  })
  .delete("/:id", async (c) => {
    const db = getDb(c.env.DB);
    const current = await findOwnReward(db, c.var.user.id, c.req.param("id"));
    await db.delete(rewards).where(eq(rewards.id, current.id));
    return c.body(null, 204);
  });
