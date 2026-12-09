import { and, desc, eq, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { logCreateSchema } from "../../shared/schemas";
import type { AppEnv } from "../app";
import { type Db, getDb } from "../db/client";
import { cycles, goals, groups, logs } from "../db/schema";
import { conflict, HttpError, notFound, parseBody } from "../lib/http";
import { toLog } from "../lib/serialize";
import { requireAuth } from "../middleware/auth";
import { loadGoalState } from "../services/goal-state";
import { planEntry, planUndo, ScoringError } from "../services/scoring";
import { findOwnCycle } from "./cycles";
import { loadPoints } from "./points";

/** Meta do usuário junto com o ciclo a que pertence. */
async function findGoalWithCycle(db: Db, userId: string, goalId: string) {
  const [row] = await db
    .select({ goal: goals, cycle: cycles })
    .from(goals)
    .innerJoin(groups, eq(groups.id, goals.groupId))
    .innerJoin(cycles, eq(cycles.id, groups.cycleId))
    .where(and(eq(goals.id, goalId), eq(goals.userId, userId)));
  if (!row) throw notFound("Meta");
  return row;
}

function scoringError(err: unknown): never {
  if (err instanceof ScoringError) throw new HttpError(400, "invalid_entry", err.message);
  throw err;
}

export const logsRoute = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/", async (c) => {
    const cycleId = c.req.query("cycleId");
    const date = c.req.query("date");
    if (!cycleId) throw new HttpError(400, "validation", "Informe cycleId", { cycleId: "Obrigatório" });
    const db = getDb(c.env.DB);
    const cycle = await findOwnCycle(db, c.var.user.id, cycleId);
    const filters: SQL[] = [eq(logs.userId, c.var.user.id), eq(groups.cycleId, cycle.id)];
    if (date) filters.push(eq(logs.date, date));
    const rows = await db
      .select({ log: logs })
      .from(logs)
      .innerJoin(goals, eq(goals.id, logs.goalId))
      .innerJoin(groups, eq(groups.id, goals.groupId))
      .where(and(...filters))
      .orderBy(desc(logs.createdAt), desc(sql`${logs}.rowid`));
    return c.json(rows.map((r) => toLog(r.log)));
  })
  .post("/", async (c) => {
    const data = await parseBody(c, logCreateSchema);
    const db = getDb(c.env.DB);
    const { goal, cycle } = await findGoalWithCycle(db, c.var.user.id, data.goalId);
    if (cycle.status !== "active") throw conflict("Este ciclo está encerrado");
    if (data.date < cycle.startDate || data.date > cycle.endDate) {
      throw new HttpError(400, "validation", "Data fora do ciclo", {
        date: `Escolha uma data entre ${cycle.startDate} e ${cycle.endDate}`,
      });
    }

    const state = await loadGoalState(db, goal.id);
    let plan: ReturnType<typeof planEntry>;
    try {
      plan = planEntry(goal, state, { amount: data.amount, position: data.position });
    } catch (err) {
      scoringError(err);
    }

    const base = { userId: c.var.user.id, goalId: goal.id, date: data.date };
    const progressInsert = db
      .insert(logs)
      .values({
        ...base,
        kind: "progress",
        amount: plan.amount,
        position: plan.position,
        points: plan.points,
        note: data.note || null,
      })
      .returning();
    let inserted: Awaited<typeof progressInsert>[];
    try {
      inserted =
        plan.bonus !== null
          ? await db.batch([
              progressInsert,
              db
                .insert(logs)
                .values({ ...base, kind: "bonus", amount: 0, points: plan.bonus })
                .returning(),
            ])
          : [await progressInsert];
    } catch (err) {
      // Índice único do bônus: outro registro concluiu a meta ao mesmo tempo.
      if (String(err).includes("UNIQUE")) throw conflict("A meta foi atualizada ao mesmo tempo; tente de novo");
      throw err;
    }

    const [logRow] = inserted[0] ?? [];
    const [bonusRow] = inserted[1] ?? [];
    if (!logRow) throw new Error("insert sem retorno");
    return c.json(
      {
        log: toLog(logRow),
        bonus: bonusRow ? toLog(bonusRow) : null,
        progress: plan.progressAfter,
        completed: plan.progressAfter >= goal.target,
      },
      201,
    );
  })
  .delete("/:id", async (c) => {
    const db = getDb(c.env.DB);
    const log = await db.query.logs.findFirst({
      where: and(eq(logs.id, c.req.param("id")), eq(logs.userId, c.var.user.id)),
    });
    if (!log) throw notFound("Registro");
    if (log.kind === "bonus") {
      throw new HttpError(400, "invalid_entry", "O bônus é estornado desfazendo o registro que concluiu a meta");
    }
    const { goal, cycle } = await findGoalWithCycle(db, c.var.user.id, log.goalId);
    if (cycle.status !== "active") throw conflict("Este ciclo está encerrado");

    const latest = await db.query.logs.findFirst({
      where: and(eq(logs.goalId, goal.id), eq(logs.kind, "progress")),
      // rowid desempata registros criados no mesmo milissegundo.
      orderBy: [desc(logs.createdAt), desc(sql`rowid`)],
      columns: { id: true },
    });
    const state = await loadGoalState(db, goal.id);
    let plan: ReturnType<typeof planUndo>;
    try {
      plan = planUndo(goal, state, { amount: log.amount, isLatest: latest?.id === log.id });
    } catch (err) {
      scoringError(err);
    }

    const bonus = plan.revokeBonus
      ? await db.query.logs.findFirst({ where: and(eq(logs.goalId, goal.id), eq(logs.kind, "bonus")) })
      : undefined;
    const lost = log.points + (bonus?.points ?? 0);
    const { balance } = await loadPoints(db, c.var.user.id);
    if (balance - lost < 0) {
      throw conflict(
        `Não dá para desfazer: ${lost} pontos sairiam do saldo, mas parte já foi gasta na loja (saldo atual ${balance}). Desfaça um resgate antes.`,
      );
    }

    const deleteLog = db.delete(logs).where(eq(logs.id, log.id));
    if (plan.revokeBonus) {
      await db.batch([deleteLog, db.delete(logs).where(and(eq(logs.goalId, goal.id), eq(logs.kind, "bonus")))]);
    } else {
      await deleteLog;
    }
    return c.json({ revokedBonus: plan.revokeBonus, progress: plan.progressAfter });
  });
