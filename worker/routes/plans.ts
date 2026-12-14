import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { isBeforeStart, isLockedOn } from "../../shared/deadline";
import { dayPlanPutSchema } from "../../shared/schemas";
import type { AppEnv } from "../app";
import { type Db, getDb } from "../db/client";
import { dayPlanItems, dayPlans } from "../db/schema";
import { conflict, HttpError, notFound, parseBody } from "../lib/http";
import { requireAuth } from "../middleware/auth";
import { findPlan, hasLogsOn, loadSettings, planView } from "../services/day-plan-store";
import { loadGoalStates } from "../services/goal-state";
import { findGoalWithCycle } from "./goals";

const isoDate = z.iso.date();

function parseDate(raw: string) {
  const r = isoDate.safeParse(raw);
  if (!r.success) throw new HttpError(400, "validation", "Data inválida (use AAAA-MM-DD)");
  return r.data;
}

const lockedMessage = "O plano deste dia já está valendo: ele trava no primeiro registro do dia";

/** O plano só muda antes do primeiro registro do dia. */
async function ensureEditable(
  db: Db,
  userId: string,
  date: string,
  plan: { id: string; lockedAt: Date | null } | undefined,
) {
  if (plan?.lockedAt) throw new HttpError(409, "plan_locked", lockedMessage);
  if (await hasLogsOn(db, userId, date)) {
    if (plan) await db.update(dayPlans).set({ lockedAt: new Date() }).where(eq(dayPlans.id, plan.id));
    throw new HttpError(409, "plan_locked", "Você já registrou atividades neste dia: o plano precisa ser feito antes");
  }
}

/** Cada item precisa ser de uma meta aberta, que aceite registros nessa data. */
async function validateItems(db: Db, userId: string, date: string, items: { goalId: string; amount: number }[]) {
  const rows = await Promise.all(items.map((i) => findGoalWithCycle(db, userId, i.goalId)));
  const states = await loadGoalStates(
    db,
    rows.map((r) => r.goal.id),
  );
  const fields: Record<string, string> = {};
  items.forEach((item, i) => {
    const { goal, cycle } = rows[i] as (typeof rows)[number];
    const progress = states.get(goal.id)?.progress ?? 0;
    const key = `items.${i}.goalId`;
    if (cycle.status !== "active") fields[key] = `${goal.name}: o ciclo está encerrado`;
    else if (date < cycle.startDate || date > cycle.endDate) fields[key] = `${goal.name}: data fora do ciclo`;
    else if (isBeforeStart(goal, date)) fields[key] = `${goal.name}: só começa em ${goal.startDate}`;
    else if (isLockedOn(goal, date)) fields[key] = `${goal.name}: o prazo terminou em ${goal.dueDate}`;
    else if (progress >= goal.target) fields[key] = `${goal.name}: meta já concluída`;
    else if (goal.mode === "position" && item.amount > goal.target - progress) {
      fields[`items.${i}.amount`] = `${goal.name}: faltam só ${goal.target - progress} ${goal.unit}`;
    }
  });
  if (Object.keys(fields).length > 0) {
    throw new HttpError(400, "validation", Object.values(fields).join("; "), fields);
  }
}

export const plansRoute = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/:date", async (c) => {
    const date = parseDate(c.req.param("date"));
    const db = getDb(c.env.DB);
    const plan = await findPlan(db, c.var.user.id, date);
    return c.json(plan ? await planView(db, c.var.user.id, plan) : null);
  })
  .put("/:date", async (c) => {
    const date = parseDate(c.req.param("date"));
    const { items } = await parseBody(c, dayPlanPutSchema);
    const db = getDb(c.env.DB);
    const userId = c.var.user.id;
    const existing = await findPlan(db, userId, date);
    await ensureEditable(db, userId, date, existing);
    await validateItems(db, userId, date, items);

    const { dailyPlanBonus: bonus } = await loadSettings(db, userId);
    const planId = existing?.id ?? crypto.randomUUID();
    const itemRows = items.map((i) => ({ userId, planId, goalId: i.goalId, amount: i.amount }));
    const savePlan = existing
      ? db.update(dayPlans).set({ bonus }).where(eq(dayPlans.id, planId))
      : db.insert(dayPlans).values({ id: planId, userId, date, bonus });
    try {
      await db.batch([
        savePlan,
        db.delete(dayPlanItems).where(eq(dayPlanItems.planId, planId)),
        db.insert(dayPlanItems).values(itemRows),
      ]);
    } catch (err) {
      if (String(err).includes("UNIQUE")) throw conflict("O plano foi alterado ao mesmo tempo; tente de novo");
      throw err;
    }
    const plan = await findPlan(db, userId, date);
    if (!plan) throw new Error("plano sem retorno");
    return c.json(await planView(db, userId, plan));
  })
  .delete("/:date", async (c) => {
    const date = parseDate(c.req.param("date"));
    const db = getDb(c.env.DB);
    const plan = await findPlan(db, c.var.user.id, date);
    if (!plan) throw notFound("Plano");
    await ensureEditable(db, c.var.user.id, date, plan);
    await db.delete(dayPlans).where(and(eq(dayPlans.id, plan.id), eq(dayPlans.userId, c.var.user.id)));
    return c.body(null, 204);
  });
