/**
 * Cálculos do painel — funções puras.
 *
 * - Meta: progresso / alvo, limitado a 100%.
 * - Grupo: média simples das metas (grupos sem metas ficam fora do geral).
 * - Geral: média dos grupos ponderada pelo peso; se todos os pesos forem 0, média simples.
 * - Ritmo: quanto falta ÷ dias restantes contando hoje.
 * - Status: "ahead" se o % da meta ≥ % do tempo decorrido; "behind" caso contrário; "done" se concluída.
 */

export type DashboardInput = {
  cycle: { startDate: string; endDate: string };
  today: string;
  groups: {
    id: string;
    name: string;
    icon: string | null;
    weight: number;
    goals: { id: string; name: string; unit: string; target: number }[];
  }[];
  /** Progresso e pontos somados por dia e meta (registros e bônus). */
  daily: { date: string; goalId: string; amount: number; points: number }[];
};

import type { Dashboard, DashboardGoal, DashboardGroup } from "../../shared/dashboard";

export type { Dashboard };

const DAY = 86_400_000;
const toTime = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const toIso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Dias entre duas datas, contando as duas pontas. */
export function daysBetween(start: string, end: string) {
  return Math.round((toTime(end) - toTime(start)) / DAY) + 1;
}

const clamp01 = (n: number) => Math.min(Math.max(n, 0), 1);

function overallRatio(groups: { weight: number; ratio: number; size: number }[]) {
  const withGoals = groups.filter((g) => g.size > 0);
  if (withGoals.length === 0) return 0;
  const totalWeight = withGoals.reduce((s, g) => s + g.weight, 0);
  if (totalWeight === 0) return withGoals.reduce((s, g) => s + g.ratio, 0) / withGoals.length;
  return withGoals.reduce((s, g) => s + g.weight * g.ratio, 0) / totalWeight;
}

function groupRatios(groups: DashboardInput["groups"], progressOf: (goalId: string) => number) {
  return groups.map((g) => {
    const ratios = g.goals.map((goal) => clamp01(progressOf(goal.id) / goal.target));
    return {
      weight: g.weight,
      size: g.goals.length,
      ratio: ratios.length ? ratios.reduce((s, r) => s + r, 0) / ratios.length : 0,
    };
  });
}

export function buildDashboard({ cycle, today, groups, daily }: DashboardInput): Dashboard {
  const total = daysBetween(cycle.startDate, cycle.endDate);
  const elapsed = Math.min(Math.max(daysBetween(cycle.startDate, today), 0), total);
  const left = today > cycle.endDate ? 0 : total - Math.max(elapsed - 1, 0);
  const timeRatio = elapsed / total;

  const totals = new Map<string, number>();
  for (const d of daily) totals.set(d.goalId, (totals.get(d.goalId) ?? 0) + d.amount);
  const progressOf = (id: string) => totals.get(id) ?? 0;

  const dashGroups: DashboardGroup[] = groups.map((g) => {
    const goals = g.goals.map((goal): DashboardGoal => {
      const progress = progressOf(goal.id);
      const ratio = clamp01(progress / goal.target);
      const completed = progress >= goal.target;
      const remaining = Math.max(goal.target - progress, 0);
      return {
        ...goal,
        progress,
        ratio,
        completed,
        remaining,
        perDay: completed || left === 0 ? null : remaining / left,
        status: completed ? "done" : ratio >= timeRatio ? "ahead" : "behind",
      };
    });
    const ratio = goals.length ? goals.reduce((s, x) => s + x.ratio, 0) / goals.length : 0;
    return { id: g.id, name: g.name, icon: g.icon, weight: g.weight, ratio, goals };
  });

  // Série diária: do início do ciclo até hoje (ou até o fim, se já acabou).
  const lastDay = today < cycle.endDate ? today : cycle.endDate;
  const byDate = new Map<string, DashboardInput["daily"]>();
  for (const d of daily) byDate.set(d.date, [...(byDate.get(d.date) ?? []), d]);
  const running = new Map<string, number>();
  for (const d of daily) if (d.date < cycle.startDate) running.set(d.goalId, (running.get(d.goalId) ?? 0) + d.amount);

  const series: Dashboard["series"] = [];
  for (let t = toTime(cycle.startDate), i = 1; t <= toTime(lastDay); t += DAY, i++) {
    const date = toIso(t);
    let points = 0;
    for (const d of byDate.get(date) ?? []) {
      running.set(d.goalId, (running.get(d.goalId) ?? 0) + d.amount);
      points += d.points;
    }
    const overall = overallRatio(groupRatios(groups, (id) => running.get(id) ?? 0));
    series.push({ date, points, overall, ideal: i / total });
  }

  return {
    overall: overallRatio(dashGroups.map((g) => ({ weight: g.weight, ratio: g.ratio, size: g.goals.length }))),
    time: { total, elapsed, left, ratio: timeRatio },
    cyclePoints: daily.reduce((s, d) => s + d.points, 0),
    groups: dashGroups,
    series,
  };
}
