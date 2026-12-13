import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import type { Cycle, Goal, Group, Reward } from "../shared/schemas";

/** Backend em memória para testes de tela; imita as regras principais da API. */
export function createFakeDb() {
  return {
    cycles: [] as Cycle[],
    groups: [] as Group[],
    goals: [] as Goal[],
    rewards: [] as Reward[],
  };
}

export const db = createFakeDb();

let seq = 0;
const nextId = (p: string) => `${p}-${++seq}`;
const notFound = () => HttpResponse.json({ error: { code: "not_found", message: "Não encontrado" } }, { status: 404 });

export const handlers = [
  http.get("/api/cycles", () => HttpResponse.json(db.cycles)),
  http.post("/api/cycles", async ({ request }) => {
    const body = (await request.json()) as Omit<Cycle, "id" | "status">;
    const active = db.cycles.find((c) => c.status === "active");
    if (active) {
      return HttpResponse.json(
        { error: { code: "conflict", message: `Já existe um ciclo ativo ("${active.name}"). Encerre-o antes.` } },
        { status: 409 },
      );
    }
    const cycle: Cycle = { id: nextId("c"), status: "active", ...body };
    db.cycles.push(cycle);
    return HttpResponse.json(cycle, { status: 201 });
  }),
  http.get("/api/cycles/:id/tree", ({ params }) => {
    const cycle = db.cycles.find((c) => c.id === params.id);
    if (!cycle) return notFound();
    const groups = db.groups
      .filter((g) => g.cycleId === cycle.id)
      .map((g) => ({ ...g, goals: db.goals.filter((goal) => goal.groupId === g.id) }));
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
    const body = (await request.json()) as Omit<Goal, "id" | "sort">;
    const goal: Goal = { id: nextId("m"), sort: db.goals.length, ...body };
    db.goals.push(goal);
    return HttpResponse.json(goal, { status: 201 });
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
