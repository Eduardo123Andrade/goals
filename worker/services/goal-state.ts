import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { logs } from "../db/schema";
import type { GoalState } from "./scoring";

/** Progresso acumulado e existência dos bônus para várias metas, numa consulta. */
export async function loadGoalStates(db: Db, goalIds: string[]): Promise<Map<string, GoalState>> {
  const states = new Map<string, GoalState>(
    goalIds.map((id) => [id, { progress: 0, hasBonus: false, hasEarlyBonus: false }]),
  );
  if (goalIds.length === 0) return states;
  const rows = await db
    .select({
      goalId: logs.goalId,
      progress: sql<number>`coalesce(sum(case when ${logs.kind} = 'progress' then ${logs.amount} end), 0)`,
      bonuses: sql<number>`sum(case when ${logs.kind} = 'bonus' then 1 else 0 end)`,
      earlyBonuses: sql<number>`sum(case when ${logs.kind} = 'early_bonus' then 1 else 0 end)`,
    })
    .from(logs)
    .where(inArray(logs.goalId, goalIds))
    .groupBy(logs.goalId);
  for (const r of rows) {
    states.set(r.goalId, {
      progress: Number(r.progress),
      hasBonus: Number(r.bonuses) > 0,
      hasEarlyBonus: Number(r.earlyBonuses) > 0,
    });
  }
  return states;
}

export async function loadGoalState(db: Db, goalId: string): Promise<GoalState> {
  return (await loadGoalStates(db, [goalId])).get(goalId) ?? { progress: 0, hasBonus: false, hasEarlyBonus: false };
}

export async function hasLogs(db: Db, goalId: string) {
  const row = await db.query.logs.findFirst({ where: and(eq(logs.goalId, goalId)), columns: { id: true } });
  return Boolean(row);
}
