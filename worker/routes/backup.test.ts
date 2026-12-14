import { describe, expect, it } from "vitest";
import type { Backup, ImportSummary } from "../../shared/backup";
import type { CycleTree, Points, Redemption } from "../../shared/schemas";
import { loginClient } from "../../test/worker-helpers";

async function cenario() {
  const ana = await loginClient("ana@example.com");
  const antigo = await ana.makeCycle({ name: "2026", startDate: "2026-01-01", endDate: "2026-12-31" });
  const g0 = await ana.makeGroup(antigo.id, { name: "Antigo", weight: 5 });
  const velha = await ana.makeGoal(g0.id, { name: "Velha", target: 2, pointsPerUnit: 10, completionBonus: 50 });
  await ana.post("/api/logs", { goalId: velha.id, date: "2026-05-01", amount: 2 });
  await ana.post(`/api/cycles/${antigo.id}/close`);

  const atual = await ana.makeCycle({ name: "2027", startDate: "2027-01-01", endDate: "2027-12-31" });
  const g1 = await ana.makeGroup(atual.id, { name: "Livros", weight: 20, icon: "📚" });
  const livro = await ana.makeGoal(g1.id, {
    name: "Livro",
    mode: "position",
    unit: "páginas",
    target: 100,
    pointsPerUnit: 2,
  });
  await ana.post("/api/logs", { goalId: livro.id, date: "2027-01-03", position: 30, note: "bom" });
  const cafe = await ana.makeReward({ name: "Café", cost: 50, icon: "☕" });
  await ana.post("/api/redemptions", { rewardId: cafe.id });
  return { ana, atual };
}

/** Troca ids gerados no banco (que mudam ao importar) por posições estáveis. */
function semVolateis(b: Backup) {
  const goalPos = new Map<string, string>();
  b.cycles.forEach((c, ci) => {
    c.groups.forEach((g, gi) => {
      g.goals.forEach((goal, i) => {
        if (goal.key) goalPos.set(goal.key, `${ci}.${gi}.${i}`);
      });
    });
  });
  return {
    ...b,
    exportedAt: "",
    cycles: b.cycles.map((c) => ({
      ...c,
      groups: c.groups.map((g) => ({ ...g, goals: g.goals.map((goal) => ({ ...goal, key: "" })) })),
    })),
    rewards: b.rewards.map((r) => ({ ...r, key: "" })),
    redemptions: b.redemptions.map((r) => ({ ...r, rewardKey: r.rewardKey ? "" : null })),
    dayPlans: (b.dayPlans ?? []).map((p) => ({
      ...p,
      items: p.items.map((i) => ({ ...i, goalKey: goalPos.get(i.goalKey) ?? "?" })),
    })),
  };
}

describe("exportar e importar", () => {
  it("exporta tudo do usuário num formato estável", async () => {
    const { ana } = await cenario();
    const res = await ana.get<Backup>("/api/data/export");
    expect(res.status).toBe(200);
    const b = res.body;
    expect(b).toMatchObject({ format: "metas-backup", version: 1 });
    expect(b.cycles.map((c) => [c.name, c.status])).toEqual([
      ["2026", "closed"],
      ["2027", "active"],
    ]);
    expect(b.cycles[0]?.groups[0]?.goals[0]?.logs.map((l) => [l.kind, l.points])).toEqual([
      ["progress", 20],
      ["bonus", 50],
    ]);
    expect(b.cycles[1]?.groups[0]?.goals[0]?.logs[0]).toMatchObject({ position: 30, note: "bom", points: 60 });
    expect(b.rewards).toEqual([expect.objectContaining({ name: "Café", cost: 50 })]);
    expect(b.redemptions).toEqual([expect.objectContaining({ name: "Café", rewardKey: b.rewards[0]?.key })]);
  });

  it("importar em outra conta reproduz os dados e o saldo", async () => {
    const { ana } = await cenario();
    const backup = (await ana.get<Backup>("/api/data/export")).body;
    const bruno = await loginClient("bruno@example.com");

    const res = await bruno.post<ImportSummary>("/api/data/import", backup);
    expect(res.body).toEqual({ cycles: 2, goals: 2, logs: 3, rewards: 1, redemptions: 1, dayPlans: 0 });
    expect((await bruno.get<Points>("/api/points")).body).toEqual((await ana.get<Points>("/api/points")).body);

    const reexport = (await bruno.get<Backup>("/api/data/export")).body;
    expect(semVolateis(reexport)).toEqual(semVolateis(backup));

    // O resgate continua ligado à recompensa importada.
    const [red] = (await bruno.get<Redemption[]>("/api/redemptions")).body;
    expect(red?.rewardId).toBeTruthy();
  });

  it("leva planos do dia (com o bônus creditado) e a configuração do bônus", async () => {
    const ana = await loginClient("ana@example.com");
    const cycle = await ana.makeCycle({ startDate: "2027-01-01", endDate: "2027-03-31" });
    const group = await ana.makeGroup(cycle.id);
    const goal = await ana.makeGoal(group.id, { target: 10 });
    await ana.patch("/api/settings", { dailyPlanBonus: 35 });
    await ana.put("/api/plans/2027-01-05", { items: [{ goalId: goal.id, amount: 2 }] });
    await ana.put("/api/plans/2027-01-06", { items: [{ goalId: goal.id, amount: 1 }] });
    await ana.post("/api/logs", { goalId: goal.id, date: "2027-01-05", amount: 2 });
    const backup = (await ana.get<Backup>("/api/data/export")).body;
    expect(backup.settings).toEqual({ dailyPlanBonus: 35 });
    expect(backup.dayPlans).toEqual([
      expect.objectContaining({ date: "2027-01-05", bonus: 35, awarded: 35, lockedAt: expect.any(Number) }),
      expect.objectContaining({ date: "2027-01-06", awarded: 0, lockedAt: null }),
    ]);

    const bruno = await loginClient("bruno@example.com");
    const res = await bruno.post<ImportSummary>("/api/data/import", backup);
    expect(res.body).toMatchObject({ dayPlans: 2 });
    expect((await bruno.get<Points>("/api/points")).body).toEqual((await ana.get<Points>("/api/points")).body);
    expect(semVolateis((await bruno.get<Backup>("/api/data/export")).body)).toEqual(semVolateis(backup));

    const broken = { ...backup, dayPlans: [{ ...backup.dayPlans?.[0], items: [{ goalKey: "x", amount: 1 }] }] };
    expect((await bruno.post("/api/data/import", broken)).status).toBe(400);
  });

  it("preserva prazo e bônus antecipado; arquivos antigos sem esses campos continuam válidos", async () => {
    const ana = await loginClient("ana@example.com");
    const cycle = await ana.makeCycle({ startDate: "2027-01-01", endDate: "2027-03-31" });
    const group = await ana.makeGroup(cycle.id);
    const goal = await ana.makeGoal(group.id, { target: 1, dueDate: "2027-01-10", earlyBonus: 4 });
    await ana.post("/api/logs", { goalId: goal.id, date: "2027-01-02", amount: 1 });
    const backup = (await ana.get<Backup>("/api/data/export")).body;
    const exported = backup.cycles[0]?.groups[0]?.goals[0];
    expect(exported).toMatchObject({ dueDate: "2027-01-10", earlyBonus: 4 });
    expect(exported?.logs.map((l) => l.kind)).toEqual(["progress", "early_bonus"]);

    const bruno = await loginClient("bruno@example.com");
    expect((await bruno.post("/api/data/import", backup)).status).toBe(200);
    expect((await bruno.get<Points>("/api/points")).body).toEqual((await ana.get<Points>("/api/points")).body);

    const antigo = structuredClone(backup) as unknown as {
      cycles: { groups: { goals: Record<string, unknown>[] }[] }[];
    };
    for (const g of antigo.cycles[0]?.groups[0]?.goals ?? []) {
      delete g.dueDate;
      delete g.earlyBonus;
      g.logs = [];
    }
    expect((await bruno.post("/api/data/import", antigo)).status).toBe(200);
    const reexport = (await bruno.get<Backup>("/api/data/export")).body;
    expect(reexport.cycles[0]?.groups[0]?.goals[0]).toMatchObject({ dueDate: null, earlyBonus: 0 });
  });

  it("importa arquivo com vários ciclos ativos", async () => {
    const { ana } = await cenario();
    const backup = (await ana.get<Backup>("/api/data/export")).body;
    const doisAtivos = { ...backup, cycles: backup.cycles.map((c) => ({ ...c, status: "active" as const })) };
    const res = await ana.post<ImportSummary>("/api/data/import", doisAtivos);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ cycles: 2 });
  });

  it("importar substitui os dados atuais do usuário", async () => {
    const { ana, atual } = await cenario();
    const vazio: Backup = {
      format: "metas-backup",
      version: 1,
      exportedAt: "x",
      cycles: [],
      rewards: [],
      redemptions: [],
    };
    await ana.post("/api/data/import", vazio);
    expect((await ana.get("/api/cycles")).body).toEqual([]);
    expect((await ana.get(`/api/cycles/${atual.id}/tree`)).status).toBe(404);
    expect((await ana.get<Points>("/api/points")).body).toEqual({ earned: 0, spent: 0, balance: 0 });
  });

  it("arquivo inválido é recusado sem apagar nada", async () => {
    const { ana } = await cenario();
    const backup = (await ana.get<Backup>("/api/data/export")).body;
    const gastador = {
      ...backup,
      redemptions: [{ rewardKey: null, name: "X", icon: null, cost: 999_999, createdAt: 1 }],
    };
    expect((await ana.post("/api/data/import", gastador)).status).toBe(400);
    expect((await ana.post("/api/data/import", { format: "outro" })).status).toBe(400);

    expect((await ana.get<unknown[]>("/api/cycles")).body).toHaveLength(2);
  });

  it("importa volumes acima do limite de parâmetros do D1", async () => {
    const ana = await loginClient("ana@example.com");
    const logs = Array.from({ length: 400 }, (_, i) => ({
      date: "2027-01-01",
      kind: "progress" as const,
      amount: 1,
      position: null,
      points: 1,
      note: null,
      createdAt: i,
    }));
    const backup: Backup = {
      format: "metas-backup",
      version: 1,
      exportedAt: "x",
      cycles: [
        {
          name: "Grande",
          startDate: "2027-01-01",
          endDate: "2027-12-31",
          status: "active",
          groups: [
            {
              name: "G",
              weight: 1,
              icon: null,
              sort: 0,
              goals: [
                {
                  name: "M",
                  target: 1000,
                  unit: "u",
                  mode: "count",
                  pointsPerUnit: 1,
                  completionBonus: 0,
                  sort: 0,
                  logs,
                },
              ],
            },
          ],
        },
      ],
      rewards: [],
      redemptions: [],
    };
    expect((await ana.post<ImportSummary>("/api/data/import", backup)).body.logs).toBe(400);
    const [cycle] = (await ana.get<{ id: string }[]>("/api/cycles")).body;
    const tree = await ana.get<CycleTree>(`/api/cycles/${cycle?.id}/tree`);
    expect(tree.body.groups[0]?.goals[0]?.progress).toBe(400);
  });

  it("exportação contém só os dados do próprio usuário", async () => {
    await cenario();
    const bruno = await loginClient("bruno@example.com");
    const b = (await bruno.get<Backup>("/api/data/export")).body;
    expect([b.cycles, b.rewards, b.redemptions]).toEqual([[], [], []]);
  });
});
