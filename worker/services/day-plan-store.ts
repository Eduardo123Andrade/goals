import { and, eq, inArray, sql } from "drizzle-orm";
import type { DayPlan, Settings } from "../../shared/schemas";
import type { Db } from "../db/client";
import { cycles, dayPlanItems, dayPlans, goals, groups, logs, settings } from "../db/schema";
import { dayBonusChange, isPlanComplete, type PlanItem } from "./day-plan";

export const DEFAULT_SETTINGS: Settings = { dailyPlanBonus: 20 };

export async function loadSettings(db: Db, userId: string): Promise<Settings> {
  const row = await db.query.settings.findFirst({ where: eq(settings.userId, userId) });
  return row ? { dailyPlanBonus: row.dailyPlanBonus } : DEFAULT_SETTINGS;
}

export function findPlan(db: Db, userId: string, date: string) {
  return db.query.dayPlans.findFirst({ where: and(eq(dayPlans.userId, userId), eq(dayPlans.date, date)) });
}

export async function loadPlanItems(db: Db, planId: string): Promise<PlanItem[]> {
  return db
    .select({ goalId: dayPlanItems.goalId, amount: dayPlanItems.amount })
    .from(dayPlanItems)
    .where(eq(dayPlanItems.planId, planId));
}

/** Quantidade registrada por meta numa data (só registros de progresso). */
export async function doneOnDate(db: Db, userId: string, date: string, goalIds: string[]) {
  const done = new Map<string, number>();
  if (goalIds.length === 0) return done;
  const rows = await db
    .select({ goalId: logs.goalId, amount: sql<number>`coalesce(sum(${logs.amount}), 0)` })
    .from(logs)
    .where(and(eq(logs.userId, userId), eq(logs.date, date), eq(logs.kind, "progress"), inArray(logs.goalId, goalIds)))
    .groupBy(logs.goalId);
  for (const r of rows) done.set(r.goalId, Number(r.amount));
  return done;
}

export async function hasLogsOn(db: Db, userId: string, date: string) {
  const row = await db.query.logs.findFirst({
    where: and(eq(logs.userId, userId), eq(logs.date, date), eq(logs.kind, "progress")),
    columns: { id: true },
  });
  return Boolean(row);
}

/**
 * Depois de um registro na data: trava o plano (primeiro registro do dia) e credita o bônus
 * se o plano acabou de ser cumprido. Devolve os pontos creditados, ou `null`.
 */
export async function settleAfterEntry(db: Db, userId: string, date: string): Promise<number | null> {
  const plan = await findPlan(db, userId, date);
  if (!plan) return null;
  if (!plan.lockedAt) {
    await db.update(dayPlans).set({ lockedAt: new Date() }).where(eq(dayPlans.id, plan.id));
  }
  const items = await loadPlanItems(db, plan.id);
  const done = await doneOnDate(
    db,
    userId,
    date,
    items.map((i) => i.goalId),
  );
  if (dayBonusChange(plan, items, done) !== "award") return null;
  // `awarded = 0` na condição: dois registros simultâneos não creditam duas vezes.
  const updated = await db
    .update(dayPlans)
    .set({ awarded: plan.bonus })
    .where(and(eq(dayPlans.id, plan.id), eq(dayPlans.awarded, 0)))
    .returning({ id: dayPlans.id });
  return updated.length > 0 ? plan.bonus : null;
}

/**
 * Antes de desfazer um registro: o plano da data perde o bônus se deixar de estar cumprido.
 * Devolve o plano a estornar (com os pontos), ou `null`.
 */
export async function planRevokedByUndo(db: Db, userId: string, log: { date: string; goalId: string; amount: number }) {
  const plan = await findPlan(db, userId, log.date);
  if (!plan || plan.awarded === 0) return null;
  const items = await loadPlanItems(db, plan.id);
  if (!items.some((i) => i.goalId === log.goalId)) return null;
  const done = await doneOnDate(
    db,
    userId,
    log.date,
    items.map((i) => i.goalId),
  );
  done.set(log.goalId, (done.get(log.goalId) ?? 0) - log.amount);
  return dayBonusChange(plan, items, done) === "revoke" ? plan : null;
}

/** Plano pronto para a tela, com nomes das metas e quanto já foi feito no dia. */
export async function planView(db: Db, userId: string, plan: typeof dayPlans.$inferSelect): Promise<DayPlan> {
  const rows = await db
    .select({
      goalId: dayPlanItems.goalId,
      amount: dayPlanItems.amount,
      goalName: goals.name,
      unit: goals.unit,
      mode: goals.mode,
      groupName: groups.name,
      cycleName: cycles.name,
    })
    .from(dayPlanItems)
    .innerJoin(goals, eq(goals.id, dayPlanItems.goalId))
    .innerJoin(groups, eq(groups.id, goals.groupId))
    .innerJoin(cycles, eq(cycles.id, groups.cycleId))
    .where(eq(dayPlanItems.planId, plan.id))
    .orderBy(cycles.startDate, groups.sort, goals.sort);
  const done = await doneOnDate(
    db,
    userId,
    plan.date,
    rows.map((r) => r.goalId),
  );
  const items = rows.map((r) => ({ ...r, done: done.get(r.goalId) ?? 0 }));
  return {
    date: plan.date,
    bonus: plan.bonus,
    awarded: plan.awarded,
    locked: plan.lockedAt !== null,
    complete: isPlanComplete(items, done),
    items,
  };
}
