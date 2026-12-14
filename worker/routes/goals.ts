import { and, eq, max } from "drizzle-orm";
import { Hono } from "hono";
import { windowError } from "../../shared/deadline";
import { goalCreateSchema, goalUpdateSchema } from "../../shared/schemas";
import type { AppEnv } from "../app";
import { type Db, getDb } from "../db/client";
import { cycles, goals, groups } from "../db/schema";
import { conflict, ensureNotEmpty, HttpError, notFound, parseBody } from "../lib/http";
import { toGoal } from "../lib/serialize";
import { requireAuth } from "../middleware/auth";
import { hasLogs } from "../services/goal-state";
import { findOwnGroup } from "./groups";

export async function findOwnGoal(db: Db, userId: string, id: string) {
  const row = await db.query.goals.findFirst({ where: and(eq(goals.id, id), eq(goals.userId, userId)) });
  if (!row) throw notFound("Meta");
  return row;
}

function checkWindow(goal: { startDate: string | null; dueDate: string | null }) {
  const message = windowError(goal);
  if (message) throw new HttpError(400, "validation", "Dados inválidos", { startDate: message });
}

/** Meta do usuário junto com o ciclo a que pertence. */
export async function findGoalWithCycle(db: Db, userId: string, goalId: string) {
  const [row] = await db
    .select({ goal: goals, cycle: cycles })
    .from(goals)
    .innerJoin(groups, eq(groups.id, goals.groupId))
    .innerJoin(cycles, eq(cycles.id, groups.cycleId))
    .where(and(eq(goals.id, goalId), eq(goals.userId, userId)));
  if (!row) throw notFound("Meta");
  return row;
}

export const goalsRoute = new Hono<AppEnv>()
  .use(requireAuth)
  .post("/", async (c) => {
    const data = await parseBody(c, goalCreateSchema);
    checkWindow(data);
    const db = getDb(c.env.DB);
    const group = await findOwnGroup(db, c.var.user.id, data.groupId);
    const [last] = await db
      .select({ sort: max(goals.sort) })
      .from(goals)
      .where(eq(goals.groupId, group.id));
    const [row] = await db
      .insert(goals)
      .values({ ...data, userId: c.var.user.id, sort: (last?.sort ?? -1) + 1 })
      .returning();
    if (!row) throw new Error("insert sem retorno");
    return c.json(toGoal(row), 201);
  })
  .patch("/:id", async (c) => {
    const data = await parseBody(c, goalUpdateSchema);
    ensureNotEmpty(data);
    const db = getDb(c.env.DB);
    const current = await findOwnGoal(db, c.var.user.id, c.req.param("id"));
    checkWindow({ ...current, ...data });
    if (data.mode && data.mode !== current.mode && (await hasLogs(db, current.id))) {
      throw conflict("Não dá para mudar o tipo de registro de uma meta que já tem registros");
    }
    const [row] = await db.update(goals).set(data).where(eq(goals.id, current.id)).returning();
    if (!row) throw notFound("Meta");
    return c.json(toGoal(row));
  })
  .delete("/:id", async (c) => {
    const db = getDb(c.env.DB);
    const current = await findOwnGoal(db, c.var.user.id, c.req.param("id"));
    await db.delete(goals).where(eq(goals.id, current.id));
    return c.body(null, 204);
  });
