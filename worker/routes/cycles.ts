import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { Hono } from "hono";
import { cycleCreateSchema, cycleUpdateSchema } from "../../shared/schemas";
import type { AppEnv } from "../app";
import { type Db, getDb } from "../db/client";
import { cycles, goals, groups } from "../db/schema";
import { conflict, ensureNotEmpty, HttpError, notFound, parseBody } from "../lib/http";
import { toCycle, toGoal, toGroup } from "../lib/serialize";
import { requireAuth } from "../middleware/auth";
import { loadGoalStates } from "../services/goal-state";

export async function findOwnCycle(db: Db, userId: string, id: string) {
  const row = await db.query.cycles.findFirst({ where: and(eq(cycles.id, id), eq(cycles.userId, userId)) });
  if (!row) throw notFound("Ciclo");
  return row;
}

async function assertNoOtherActive(db: Db, userId: string, exceptId?: string) {
  const active = await db.query.cycles.findFirst({
    where: and(eq(cycles.userId, userId), eq(cycles.status, "active"), exceptId ? ne(cycles.id, exceptId) : undefined),
  });
  if (active) throw conflict(`Já existe um ciclo ativo ("${active.name}"). Encerre-o antes.`);
}

export const cyclesRoute = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/", async (c) => {
    const db = getDb(c.env.DB);
    const rows = await db.query.cycles.findMany({
      where: eq(cycles.userId, c.var.user.id),
      orderBy: [desc(cycles.startDate)],
    });
    return c.json(rows.map(toCycle));
  })
  .post("/", async (c) => {
    const data = await parseBody(c, cycleCreateSchema);
    const db = getDb(c.env.DB);
    await assertNoOtherActive(db, c.var.user.id);
    const [row] = await db
      .insert(cycles)
      .values({ ...data, userId: c.var.user.id })
      .returning();
    if (!row) throw new Error("insert sem retorno");
    return c.json(toCycle(row), 201);
  })
  .get("/:id/tree", async (c) => {
    const db = getDb(c.env.DB);
    const cycle = await findOwnCycle(db, c.var.user.id, c.req.param("id"));
    const groupRows = await db.query.groups.findMany({
      where: eq(groups.cycleId, cycle.id),
      orderBy: [asc(groups.sort), asc(groups.createdAt)],
    });
    const goalRows = groupRows.length
      ? await db.query.goals.findMany({
          where: inArray(
            goals.groupId,
            groupRows.map((g) => g.id),
          ),
          orderBy: [asc(goals.sort), asc(goals.createdAt)],
        })
      : [];
    const states = await loadGoalStates(
      db,
      goalRows.map((g) => g.id),
    );
    return c.json({
      ...toCycle(cycle),
      groups: groupRows.map((g) => ({
        ...toGroup(g),
        goals: goalRows
          .filter((goal) => goal.groupId === g.id)
          .map((goal) => {
            const progress = states.get(goal.id)?.progress ?? 0;
            return { ...toGoal(goal), progress, completed: progress >= goal.target };
          }),
      })),
    });
  })
  .patch("/:id", async (c) => {
    const data = await parseBody(c, cycleUpdateSchema);
    ensureNotEmpty(data);
    const db = getDb(c.env.DB);
    const current = await findOwnCycle(db, c.var.user.id, c.req.param("id"));
    const merged = { startDate: current.startDate, endDate: current.endDate, ...data };
    if (merged.endDate < merged.startDate) {
      throw new HttpError(400, "validation", "Dados inválidos", {
        endDate: "A data final deve ser igual ou posterior à inicial",
      });
    }
    const [row] = await db.update(cycles).set(data).where(eq(cycles.id, current.id)).returning();
    if (!row) throw notFound("Ciclo");
    return c.json(toCycle(row));
  })
  .post("/:id/close", async (c) => {
    const db = getDb(c.env.DB);
    const current = await findOwnCycle(db, c.var.user.id, c.req.param("id"));
    const [row] = await db.update(cycles).set({ status: "closed" }).where(eq(cycles.id, current.id)).returning();
    if (!row) throw notFound("Ciclo");
    return c.json(toCycle(row));
  })
  .post("/:id/reopen", async (c) => {
    const db = getDb(c.env.DB);
    const current = await findOwnCycle(db, c.var.user.id, c.req.param("id"));
    await assertNoOtherActive(db, c.var.user.id, current.id);
    const [row] = await db.update(cycles).set({ status: "active" }).where(eq(cycles.id, current.id)).returning();
    if (!row) throw notFound("Ciclo");
    return c.json(toCycle(row));
  })
  .delete("/:id", async (c) => {
    const db = getDb(c.env.DB);
    const current = await findOwnCycle(db, c.var.user.id, c.req.param("id"));
    await db.delete(cycles).where(eq(cycles.id, current.id));
    return c.body(null, 204);
  });
