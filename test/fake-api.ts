import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import type { Cycle, Goal, Group, LogEntry, Redemption, Reward } from "../shared/schemas";

/** Backend em memória para testes de tela; imita as regras principais da API. */
export function createFakeDb() {
  return {
    cycles: [] as Cycle[],
    groups: [] as Group[],
    goals: [] as Goal[],
    rewards: [] as Reward[],
    logs: [] as LogEntry[],
    redemptions: [] as Redemption[],
    /** Pontos extras (atalho para testes da loja). */
    bonusPoints: 0,
  };
}

export const db = createFakeDb();

let seq = 0;
const nextId = (p: string) => `${p}-${++seq}`;
const progressOf = (goalId: string) =>
  db.logs.filter((l) => l.goalId === goalId && l.kind === "progress").reduce((s, l) => s + l.amount, 0);
function points() {
  const earned = db.logs.reduce((s, l) => s + l.points, 0) + db.bonusPoints;
  const spent = db.redemptions.reduce((s, r) => s + r.cost, 0);
  return { earned, spent, balance: earned - spent };
}
const badRequest = (message: string) =>
  HttpResponse.json({ error: { code: "invalid_entry", message } }, { status: 400 });
const notFound = () => HttpResponse.json({ error: { code: "not_found", message: "Não encontrado" } }, { status: 404 });

export const handlers = [
  http.get("/api/cycles", () => HttpResponse.json(db.cycles)),
  http.post("/api/cycles", async ({ request }) => {
    const body = (await request.json()) as Omit<Cycle, "id" | "status">;
    const cycle: Cycle = { id: nextId("c"), status: "active", ...body };
    db.cycles.push(cycle);
    return HttpResponse.json(cycle, { status: 201 });
  }),
  http.get("/api/cycles/:id/tree", ({ params }) => {
    const cycle = db.cycles.find((c) => c.id === params.id);
    if (!cycle) return notFound();
    const groups = db.groups
      .filter((g) => g.cycleId === cycle.id)
      .map((g) => ({
        ...g,
        goals: db.goals
          .filter((goal) => goal.groupId === g.id)
          .map((goal) => ({ ...goal, progress: progressOf(goal.id), completed: progressOf(goal.id) >= goal.target })),
      }));
    return HttpResponse.json({ ...cycle, groups });
  }),
  http.post("/api/cycles/:id/:action", ({ params }) => {
    const cycle = db.cycles.find((c) => c.id === params.id);
    if (!cycle) return notFound();
    cycle.status = params.action === "close" ? "closed" : "active";
    return HttpResponse.json(cycle);
  }),
  http.post("/api/groups", async ({ request }) => {
    const body = (await request.json()) as Omit<Group, "id" | "sort">;
    const group: Group = { id: nextId("g"), sort: db.groups.length, ...body, icon: body.icon ?? null };
    db.groups.push(group);
    return HttpResponse.json(group, { status: 201 });
  }),
  http.post("/api/goals", async ({ request }) => {
    const body = (await request.json()) as Omit<Goal, "id" | "sort" | "lockAfterDue" | "startDate"> & {
      lockAfterDue?: boolean;
      startDate?: string | null;
    };
    const goal: Goal = {
      id: nextId("m"),
      sort: db.goals.length,
      ...body,
      lockAfterDue: body.lockAfterDue ?? false,
      startDate: body.startDate ?? null,
    };
    db.goals.push(goal);
    return HttpResponse.json(goal, { status: 201 });
  }),
  http.get("/api/points", () => HttpResponse.json(points())),
  http.get("/api/redemptions", () => HttpResponse.json(db.redemptions.toReversed())),
  http.post("/api/redemptions", async ({ request }) => {
    const { rewardId } = (await request.json()) as { rewardId: string };
    const reward = db.rewards.find((r) => r.id === rewardId);
    if (!reward) return notFound();
    if (points().balance < reward.cost) {
      return HttpResponse.json(
        { error: { code: "conflict", message: "Saldo insuficiente para esta recompensa" } },
        { status: 409 },
      );
    }
    const red: Redemption = {
      id: nextId("red"),
      rewardId,
      name: reward.name,
      icon: reward.icon,
      cost: reward.cost,
      createdAt: Date.now(),
    };
    db.redemptions.push(red);
    return HttpResponse.json(red, { status: 201 });
  }),
  http.delete("/api/redemptions/:id", ({ params }) => {
    db.redemptions = db.redemptions.filter((r) => r.id !== params.id);
    return new HttpResponse(null, { status: 204 });
  }),
  http.get("/api/logs", ({ request }) => {
    const date = new URL(request.url).searchParams.get("date");
    return HttpResponse.json(db.logs.filter((l) => !date || l.date === date).toReversed());
  }),
  http.post("/api/logs", async ({ request }) => {
    const body = (await request.json()) as { goalId: string; date: string; amount?: number; position?: number };
    const goal = db.goals.find((g) => g.id === body.goalId);
    if (!goal) return notFound();
    if (goal.startDate !== null && body.date < goal.startDate) {
      return HttpResponse.json(
        { error: { code: "not_started", message: `Esta meta só aceita registros a partir de ${goal.startDate}` } },
        { status: 409 },
      );
    }
    if (goal.lockAfterDue && goal.dueDate !== null && body.date > goal.dueDate) {
      return HttpResponse.json(
        { error: { code: "deadline_passed", message: `O prazo desta meta terminou em ${goal.dueDate}` } },
        { status: 409 },
      );
    }
    const before = progressOf(goal.id);
    const amount = goal.mode === "position" ? (body.position ?? 0) - before : (body.amount ?? 0);
    if (amount <= 0) return badRequest(`A posição deve ser maior que a atual (${before})`);
    const base = { goalId: goal.id, date: body.date, note: null, createdAt: Date.now() };
    const log: LogEntry = {
      ...base,
      id: nextId("l"),
      kind: "progress",
      amount,
      position: body.position ?? null,
      points: amount * goal.pointsPerUnit,
    };
    db.logs.push(log);
    const after = before + amount;
    const hasBonus = db.logs.some((l) => l.goalId === goal.id && l.kind === "bonus");
    let bonus: LogEntry | null = null;
    if (before < goal.target && after >= goal.target && !hasBonus && goal.completionBonus > 0) {
      bonus = { ...base, id: nextId("l"), kind: "bonus", amount: 0, position: null, points: goal.completionBonus };
      db.logs.push(bonus);
    }
    const hasEarly = db.logs.some((l) => l.goalId === goal.id && l.kind === "early_bonus");
    let earlyBonus: LogEntry | null = null;
    const early = goal.dueDate !== null && body.date < goal.dueDate;
    if (before < goal.target && after >= goal.target && early && !hasEarly && goal.earlyBonus > 0) {
      earlyBonus = {
        ...base,
        id: nextId("l"),
        kind: "early_bonus",
        amount: 0,
        position: null,
        points: goal.earlyBonus,
      };
      db.logs.push(earlyBonus);
    }
    const completed = after >= goal.target;
    return HttpResponse.json({ log, bonus, earlyBonus, progress: after, completed }, { status: 201 });
  }),
  http.delete("/api/logs/:id", ({ params }) => {
    const log = db.logs.find((l) => l.id === params.id);
    if (!log) return notFound();
    db.logs = db.logs.filter((l) => l.id !== log.id);
    const goal = db.goals.find((g) => g.id === log.goalId);
    const revokedBonus = Boolean(goal && progressOf(log.goalId) < goal.target);
    if (revokedBonus) db.logs = db.logs.filter((l) => !(l.goalId === log.goalId && l.kind !== "progress"));
    return HttpResponse.json({ revokedBonus, progress: progressOf(log.goalId) });
  }),
  http.get("/api/rewards", () => HttpResponse.json([...db.rewards].sort((a, b) => a.cost - b.cost))),
  http.post("/api/rewards", async ({ request }) => {
    const body = (await request.json()) as Omit<Reward, "id" | "active">;
    const reward: Reward = { id: nextId("r"), active: true, ...body, icon: body.icon ?? null };
    db.rewards.push(reward);
    return HttpResponse.json(reward, { status: 201 });
  }),
  http.patch("/api/rewards/:id", async ({ params, request }) => {
    const reward = db.rewards.find((r) => r.id === params.id);
    if (!reward) return notFound();
    Object.assign(reward, await request.json());
    return HttpResponse.json(reward);
  }),
  http.delete("/api/rewards/:id", ({ params }) => {
    db.rewards = db.rewards.filter((r) => r.id !== params.id);
    return new HttpResponse(null, { status: 204 });
  }),
];

export const server = setupServer(...handlers);

export function resetFakeDb() {
  Object.assign(db, createFakeDb());
  seq = 0;
}
