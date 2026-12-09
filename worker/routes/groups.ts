import { and, eq, max } from "drizzle-orm";
import { Hono } from "hono";
import { groupCreateSchema, groupUpdateSchema } from "../../shared/schemas";
import type { AppEnv } from "../app";
import { type Db, getDb } from "../db/client";
import { groups } from "../db/schema";
import { ensureNotEmpty, notFound, parseBody } from "../lib/http";
import { toGroup } from "../lib/serialize";
import { requireAuth } from "../middleware/auth";
import { findOwnCycle } from "./cycles";

export async function findOwnGroup(db: Db, userId: string, id: string) {
  const row = await db.query.groups.findFirst({ where: and(eq(groups.id, id), eq(groups.userId, userId)) });
  if (!row) throw notFound("Grupo");
  return row;
}

export const groupsRoute = new Hono<AppEnv>()
  .use(requireAuth)
  .post("/", async (c) => {
    const data = await parseBody(c, groupCreateSchema);
    const db = getDb(c.env.DB);
    const cycle = await findOwnCycle(db, c.var.user.id, data.cycleId);
    const [last] = await db
      .select({ sort: max(groups.sort) })
      .from(groups)
      .where(eq(groups.cycleId, cycle.id));
    const [row] = await db
      .insert(groups)
      .values({ ...data, icon: data.icon ?? null, userId: c.var.user.id, sort: (last?.sort ?? -1) + 1 })
      .returning();
    if (!row) throw new Error("insert sem retorno");
    return c.json(toGroup(row), 201);
  })
  .patch("/:id", async (c) => {
    const data = await parseBody(c, groupUpdateSchema);
    ensureNotEmpty(data);
    const db = getDb(c.env.DB);
    const current = await findOwnGroup(db, c.var.user.id, c.req.param("id"));
    const [row] = await db.update(groups).set(data).where(eq(groups.id, current.id)).returning();
    if (!row) throw notFound("Grupo");
    return c.json(toGroup(row));
  })
  .delete("/:id", async (c) => {
    const db = getDb(c.env.DB);
    const current = await findOwnGroup(db, c.var.user.id, c.req.param("id"));
    await db.delete(groups).where(eq(groups.id, current.id));
    return c.body(null, 204);
  });
