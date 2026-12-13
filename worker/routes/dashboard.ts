import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { DashboardResponse } from "../../shared/dashboard";
import type { AppEnv } from "../app";
import { getDb } from "../db/client";
import { goals, groups, logs } from "../db/schema";
import { HttpError } from "../lib/http";
import { toCycle } from "../lib/serialize";
import { requireAuth } from "../middleware/auth";
import { buildDashboard } from "../services/dashboard";
import { findOwnCycle } from "./cycles";
import { loadPoints } from "./points";

const todaySchema = z.iso.date();

export const dashboardRoute = new Hono<AppEnv>().use(requireAuth).get("/:cycleId", async (c) => {
  // "Hoje" vem do navegador (fuso do usuário); sem ele, usa a data UTC.
  const todayParam = c.req.query("today");
  if (todayParam !== undefined && !todaySchema.safeParse(todayParam).success) {
    throw new HttpError(400, "validation", "Data inválida", { today: "Use AAAA-MM-DD" });
  }
  const today = todayParam ?? new Date().toISOString().slice(0, 10);

  const db = getDb(c.env.DB);
  const userId = c.var.user.id;
  const cycle = await findOwnCycle(db, userId, c.req.param("cycleId"));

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

  const daily = goalRows.length
    ? await db
        .select({
          date: logs.date,
          goalId: logs.goalId,
          amount: sql<number>`coalesce(sum(case when ${logs.kind} = 'progress' then ${logs.amount} else 0 end), 0)`,
          points: sql<number>`coalesce(sum(${logs.points}), 0)`,
        })
        .from(logs)
        .where(
          and(
            eq(logs.userId, userId),
            inArray(
              logs.goalId,
              goalRows.map((g) => g.id),
            ),
          ),
        )
        .groupBy(logs.date, logs.goalId)
    : [];

  const dashboard = buildDashboard({
    cycle,
    today,
    groups: groupRows.map((g) => ({
      id: g.id,
      name: g.name,
      icon: g.icon,
      weight: g.weight,
      goals: goalRows
        .filter((goal) => goal.groupId === g.id)
        .map((goal) => ({ id: goal.id, name: goal.name, unit: goal.unit, target: goal.target })),
    })),
    daily: daily.map((d) => ({ ...d, amount: Number(d.amount), points: Number(d.points) })),
  });

  const { balance } = await loadPoints(db, userId);
  const body: DashboardResponse = { ...dashboard, cycle: toCycle(cycle), today, balance };
  return c.json(body);
});
