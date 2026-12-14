import { asc, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { type Backup, backupSchema, type ImportSummary } from "../../shared/backup";
import type { AppEnv } from "../app";
import { getDb } from "../db/client";
import { cycles, dayPlanItems, dayPlans, goals, groups, logs, redemptions, rewards, settings } from "../db/schema";
import { HttpError, parseBody } from "../lib/http";
import { requireAuth } from "../middleware/auth";

/** O D1 aceita no máximo 100 parâmetros por comando: divide inserts em lotes. */
const MAX_PARAMS = 100;
function chunk<T extends object>(rows: T[]): T[][] {
  if (rows.length === 0) return [];
  const perRow = Object.keys(rows[0] as object).length;
  const size = Math.max(1, Math.floor(MAX_PARAMS / perRow));
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

export const backupRoute = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/export", async (c) => {
    const db = getDb(c.env.DB);
    const userId = c.var.user.id;
    const [cycleRows, groupRows, goalRows, logRows, rewardRows, redemptionRows, planRows, itemRows, settingsRow] =
      await Promise.all([
        db.query.cycles.findMany({ where: eq(cycles.userId, userId), orderBy: [asc(cycles.startDate)] }),
        db.query.groups.findMany({ where: eq(groups.userId, userId), orderBy: [asc(groups.sort)] }),
        db.query.goals.findMany({ where: eq(goals.userId, userId), orderBy: [asc(goals.sort)] }),
        db.query.logs.findMany({ where: eq(logs.userId, userId), orderBy: [asc(logs.createdAt)] }),
        db.query.rewards.findMany({ where: eq(rewards.userId, userId), orderBy: [asc(rewards.cost)] }),
        db.query.redemptions.findMany({ where: eq(redemptions.userId, userId), orderBy: [asc(redemptions.createdAt)] }),
        db.query.dayPlans.findMany({ where: eq(dayPlans.userId, userId), orderBy: [asc(dayPlans.date)] }),
        db.query.dayPlanItems.findMany({ where: eq(dayPlanItems.userId, userId) }),
        db.query.settings.findFirst({ where: eq(settings.userId, userId) }),
      ]);

    const backup: Backup = {
      format: "metas-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      cycles: cycleRows.map((cy) => ({
        name: cy.name,
        startDate: cy.startDate,
        endDate: cy.endDate,
        status: cy.status,
        groups: groupRows
          .filter((g) => g.cycleId === cy.id)
          .map((g) => ({
            name: g.name,
            weight: g.weight,
            icon: g.icon,
            sort: g.sort,
            goals: goalRows
              .filter((goal) => goal.groupId === g.id)
              .map((goal) => ({
                key: goal.id,
                name: goal.name,
                target: goal.target,
                unit: goal.unit,
                mode: goal.mode,
                pointsPerUnit: goal.pointsPerUnit,
                completionBonus: goal.completionBonus,
                startDate: goal.startDate,
                dueDate: goal.dueDate,
                earlyBonus: goal.earlyBonus,
                lockAfterDue: goal.lockAfterDue,
                sort: goal.sort,
                logs: logRows
                  .filter((l) => l.goalId === goal.id)
                  .map((l) => ({
                    date: l.date,
                    kind: l.kind,
                    amount: l.amount,
                    position: l.position,
                    points: l.points,
                    note: l.note,
                    createdAt: l.createdAt.getTime(),
                  })),
              })),
          })),
      })),
      rewards: rewardRows.map((r) => ({ key: r.id, name: r.name, cost: r.cost, icon: r.icon, active: r.active })),
      redemptions: redemptionRows.map((r) => ({
        rewardKey: r.rewardId,
        name: r.name,
        icon: r.icon,
        cost: r.cost,
        createdAt: r.createdAt.getTime(),
      })),
      ...(settingsRow ? { settings: { dailyPlanBonus: settingsRow.dailyPlanBonus } } : {}),
      dayPlans: planRows.map((p) => ({
        date: p.date,
        bonus: p.bonus,
        awarded: p.awarded,
        lockedAt: p.lockedAt?.getTime() ?? null,
        items: itemRows.filter((i) => i.planId === p.id).map((i) => ({ goalKey: i.goalId, amount: i.amount })),
      })),
    };

    const day = backup.exportedAt.slice(0, 10);
    c.header("Content-Disposition", `attachment; filename="metas-${day}.json"`);
    return c.json(backup);
  })
  .post("/import", async (c) => {
    // Substitui TODOS os dados do usuário pelos do arquivo, numa única transação (db.batch).
    const data = await parseBody(c, backupSchema);
    const db = getDb(c.env.DB);
    const userId = c.var.user.id;

    const cycleRows: (typeof cycles.$inferInsert)[] = [];
    const groupRows: (typeof groups.$inferInsert)[] = [];
    const goalRows: (typeof goals.$inferInsert)[] = [];
    const logRows: (typeof logs.$inferInsert)[] = [];
    const goalIds = new Map<string, string>();
    for (const cy of data.cycles) {
      const cycleId = crypto.randomUUID();
      cycleRows.push({
        id: cycleId,
        userId,
        name: cy.name,
        startDate: cy.startDate,
        endDate: cy.endDate,
        status: cy.status,
      });
      for (const g of cy.groups) {
        const groupId = crypto.randomUUID();
        groupRows.push({ id: groupId, userId, cycleId, name: g.name, weight: g.weight, icon: g.icon, sort: g.sort });
        for (const goal of g.goals) {
          const goalId = crypto.randomUUID();
          const { logs: goalLogs, key, ...fields } = goal;
          if (key !== undefined) {
            if (goalIds.has(key)) throw new HttpError(400, "validation", `Chave de meta repetida: ${key}`);
            goalIds.set(key, goalId);
          }
          for (const kind of ["bonus", "early_bonus"] as const) {
            if (goalLogs.filter((l) => l.kind === kind).length > 1) {
              throw new HttpError(400, "validation", `A meta "${goal.name}" tem mais de um bônus`);
            }
          }
          goalRows.push({ id: goalId, userId, groupId, ...fields });
          for (const l of goalLogs) {
            logRows.push({ id: crypto.randomUUID(), userId, goalId, ...l, createdAt: new Date(l.createdAt) });
          }
        }
      }
    }
    const rewardIds = new Map(data.rewards.map((r) => [r.key, crypto.randomUUID()]));
    const rewardRows = data.rewards.map(({ key, ...r }) => ({ id: rewardIds.get(key) as string, userId, ...r }));
    const redemptionRows = data.redemptions.map(({ rewardKey, createdAt, ...r }) => ({
      id: crypto.randomUUID(),
      userId,
      rewardId: rewardKey ? (rewardIds.get(rewardKey) ?? null) : null,
      createdAt: new Date(createdAt),
      ...r,
    }));

    const planRows: (typeof dayPlans.$inferInsert)[] = [];
    const planItemRows: (typeof dayPlanItems.$inferInsert)[] = [];
    for (const p of data.dayPlans) {
      const planId = crypto.randomUUID();
      planRows.push({
        id: planId,
        userId,
        date: p.date,
        bonus: p.bonus,
        awarded: p.awarded,
        lockedAt: p.lockedAt === null ? null : new Date(p.lockedAt),
      });
      for (const item of p.items) {
        const goalId = goalIds.get(item.goalKey);
        if (!goalId) throw new HttpError(400, "validation", `O plano de ${p.date} aponta para uma meta que não existe`);
        planItemRows.push({ id: crypto.randomUUID(), userId, planId, goalId, amount: item.amount });
      }
    }
    if (new Set(planRows.map((p) => p.date)).size !== planRows.length) {
      throw new HttpError(400, "validation", "Há dois planos para o mesmo dia");
    }

    const statements: BatchItem<"sqlite">[] = [
      // Apagar ciclos remove grupos, metas e registros em cascata.
      db.delete(redemptions).where(eq(redemptions.userId, userId)),
      db.delete(cycles).where(eq(cycles.userId, userId)),
      db.delete(rewards).where(eq(rewards.userId, userId)),
      db.delete(dayPlans).where(eq(dayPlans.userId, userId)),
      db.delete(settings).where(eq(settings.userId, userId)),
      ...chunk(cycleRows).map((rows) => db.insert(cycles).values(rows)),
      ...chunk(groupRows).map((rows) => db.insert(groups).values(rows)),
      ...chunk(goalRows).map((rows) => db.insert(goals).values(rows)),
      ...chunk(logRows).map((rows) => db.insert(logs).values(rows)),
      ...chunk(rewardRows).map((rows) => db.insert(rewards).values(rows)),
      ...chunk(redemptionRows).map((rows) => db.insert(redemptions).values(rows)),
      ...(data.settings ? [db.insert(settings).values({ userId, ...data.settings })] : []),
      ...chunk(planRows).map((rows) => db.insert(dayPlans).values(rows)),
      ...chunk(planItemRows).map((rows) => db.insert(dayPlanItems).values(rows)),
    ];
    await db.batch(statements as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);

    const summary: ImportSummary = {
      cycles: cycleRows.length,
      goals: goalRows.length,
      logs: logRows.length,
      rewards: rewardRows.length,
      redemptions: redemptionRows.length,
      dayPlans: planRows.length,
    };
    return c.json(summary);
  });
