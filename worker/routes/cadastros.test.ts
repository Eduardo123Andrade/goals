import { describe, expect, it } from "vitest";
import { api, loginClient } from "../../test/worker-helpers";

describe("ciclos", () => {
  it("cria, lista e devolve só os campos públicos", async () => {
    const ana = await loginClient("ana@example.com");
    const created = await ana.post("/api/cycles", { name: "Q1", startDate: "2026-01-01", endDate: "2026-03-31" });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({
      id: expect.any(String),
      name: "Q1",
      startDate: "2026-01-01",
      endDate: "2026-03-31",
      status: "active",
    });
    const list = await ana.get<unknown[]>("/api/cycles");
    expect(list.body).toHaveLength(1);
  });

  it("valida datas e campos obrigatórios", async () => {
    const ana = await loginClient("ana@example.com");
    const res = await ana.post("/api/cycles", { name: " ", startDate: "2026-02-30", endDate: "2026-01-01" });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      error: { code: "validation", fields: { name: "Obrigatório", startDate: expect.any(String) } },
    });

    const invertida = await ana.post("/api/cycles", { name: "X", startDate: "2026-02-01", endDate: "2026-01-01" });
    expect(invertida.body).toMatchObject({ error: { fields: { endDate: expect.stringContaining("posterior") } } });
  });

  it("rejeita JSON inválido", async () => {
    const { cookie } = await import("../../test/worker-helpers").then((m) => m.loginAs("ana@example.com"));
    const res = await api("/api/cycles", { method: "POST", cookie, body: "{nope" });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "invalid_json" } });
  });

  it("permite só um ciclo ativo por vez", async () => {
    const ana = await loginClient("ana@example.com");
    const q1 = await ana.makeCycle({ name: "Q1" });
    const dup = await ana.post("/api/cycles", { name: "Q2", startDate: "2026-04-01", endDate: "2026-06-30" });
    expect(dup.status).toBe(409);
    expect(dup.body).toMatchObject({ error: { code: "conflict", message: expect.stringContaining("Q1") } });

    expect((await ana.post(`/api/cycles/${q1.id}/close`)).body).toMatchObject({ status: "closed" });
    const q2 = await ana.makeCycle({ name: "Q2" });

    const reopen = await ana.post(`/api/cycles/${q1.id}/reopen`);
    expect(reopen.status).toBe(409);
    await ana.post(`/api/cycles/${q2.id}/close`);
    expect((await ana.post(`/api/cycles/${q1.id}/reopen`)).body).toMatchObject({ status: "active" });
  });

  it("edita parcialmente e valida a data final contra a inicial salva", async () => {
    const ana = await loginClient("ana@example.com");
    const q1 = await ana.makeCycle({ startDate: "2026-01-01", endDate: "2026-03-31" });
    expect((await ana.patch(`/api/cycles/${q1.id}`, { name: "Novo" })).body).toMatchObject({ name: "Novo" });
    const bad = await ana.patch(`/api/cycles/${q1.id}`, { endDate: "2025-12-31" });
    expect(bad.status).toBe(400);
    expect((await ana.patch(`/api/cycles/${q1.id}`, {})).status).toBe(400);
  });

  it("árvore traz grupos e metas na ordem de criação; apagar o ciclo apaga tudo", async () => {
    const ana = await loginClient("ana@example.com");
    const cycle = await ana.makeCycle();
    const livros = await ana.makeGroup(cycle.id, { name: "Livros", weight: 20, icon: "📚" });
    const ingles = await ana.makeGroup(cycle.id, { name: "Inglês" });
    const g1 = await ana.makeGoal(livros.id, { name: "Livro A", mode: "position", unit: "páginas", target: 300 });
    await ana.makeGoal(livros.id, { name: "Livro B" });

    const tree = await ana.get<{ groups: { name: string; sort: number; goals: { name: string }[] }[] }>(
      `/api/cycles/${cycle.id}/tree`,
    );
    expect(tree.body.groups.map((g) => [g.name, g.sort])).toEqual([
      ["Livros", 0],
      ["Inglês", 1],
    ]);
    expect(tree.body.groups[0]?.goals.map((g) => g.name)).toEqual(["Livro A", "Livro B"]);
    expect(tree.body.groups[1]?.goals).toEqual([]);

    expect((await ana.del(`/api/cycles/${cycle.id}`)).status).toBe(204);
    expect((await ana.get(`/api/cycles/${cycle.id}/tree`)).status).toBe(404);
    expect((await ana.patch(`/api/groups/${ingles.id}`, { name: "x" })).status).toBe(404);
    expect((await ana.patch(`/api/goals/${g1.id}`, { name: "x" })).status).toBe(404);
  });
});

describe("grupos e metas", () => {
  it("valida campos da meta e aplica bônus padrão 0", async () => {
    const ana = await loginClient("ana@example.com");
    const group = await ana.makeGroup((await ana.makeCycle()).id);
    const bad = await ana.post("/api/goals", {
      groupId: group.id,
      name: "X",
      target: 0,
      unit: "aulas",
      mode: "outro",
      pointsPerUnit: -1,
    });
    expect(bad.status).toBe(400);
    expect(Object.keys((bad.body as { error: { fields: object } }).error.fields).sort()).toEqual([
      "mode",
      "pointsPerUnit",
      "target",
    ]);

    const ok = await ana.post("/api/goals", {
      groupId: group.id,
      name: "Aulas",
      target: 30,
      unit: "aulas",
      mode: "count",
      pointsPerUnit: 15,
    });
    expect(ok.body).toMatchObject({ completionBonus: 0, dueDate: null, earlyBonus: 0, sort: 0 });

    const badDue = await ana.post("/api/goals", { ...ok.body, groupId: group.id, dueDate: "17/12/2026" });
    expect(badDue.body).toMatchObject({ error: { fields: { dueDate: expect.any(String) } } });
  });

  it("edição parcial não apaga bônus nem prazo", async () => {
    const ana = await loginClient("ana@example.com");
    const group = await ana.makeGroup((await ana.makeCycle()).id);
    const goal = await ana.makeGoal(group.id, { completionBonus: 30, dueDate: "2026-02-10", earlyBonus: 5 });
    expect((await ana.patch(`/api/goals/${goal.id}`, { target: 40 })).body).toMatchObject({
      target: 40,
      completionBonus: 30,
      dueDate: "2026-02-10",
      earlyBonus: 5,
    });
    expect((await ana.patch(`/api/goals/${goal.id}`, { dueDate: null })).body).toMatchObject({ dueDate: null });
  });

  it("edita e apaga grupos e metas", async () => {
    const ana = await loginClient("ana@example.com");
    const group = await ana.makeGroup((await ana.makeCycle()).id);
    const goal = await ana.makeGoal(group.id);
    expect((await ana.patch(`/api/groups/${group.id}`, { weight: 30, icon: "🎓" })).body).toMatchObject({
      weight: 30,
      icon: "🎓",
    });
    expect((await ana.patch(`/api/goals/${goal.id}`, { target: 40 })).body).toMatchObject({ target: 40 });
    expect((await ana.del(`/api/groups/${group.id}`)).status).toBe(204);
    expect((await ana.patch(`/api/goals/${goal.id}`, { target: 1 })).status).toBe(404);
  });
});

describe("recompensas", () => {
  it("CRUD ordenado por custo", async () => {
    const ana = await loginClient("ana@example.com");
    const cara = await ana.makeReward({ name: "Livro", cost: 3000, icon: "🎁" });
    await ana.makeReward({ name: "Café", cost: 300 });
    expect((await ana.get<{ name: string }[]>("/api/rewards")).body.map((r) => r.name)).toEqual(["Café", "Livro"]);
    expect((await ana.patch(`/api/rewards/${cara.id}`, { active: false })).body).toMatchObject({ active: false });
    expect((await ana.post("/api/rewards", { name: "Grátis", cost: 0 })).status).toBe(400);
    expect((await ana.del(`/api/rewards/${cara.id}`)).status).toBe(204);
    expect((await ana.get<unknown[]>("/api/rewards")).body).toHaveLength(1);
  });
});

describe("isolamento entre usuários", () => {
  it("um usuário não vê nem altera os dados de outro", async () => {
    const ana = await loginClient("ana@example.com");
    const bruno = await loginClient("bruno@example.com");
    const cycle = await ana.makeCycle();
    const group = await ana.makeGroup(cycle.id);
    const goal = await ana.makeGoal(group.id);
    const reward = await ana.makeReward();

    expect((await bruno.get<unknown[]>("/api/cycles")).body).toEqual([]);
    expect((await bruno.get<unknown[]>("/api/rewards")).body).toEqual([]);

    const tentativas = [
      bruno.get(`/api/cycles/${cycle.id}/tree`),
      bruno.patch(`/api/cycles/${cycle.id}`, { name: "hack" }),
      bruno.post(`/api/cycles/${cycle.id}/close`),
      bruno.del(`/api/cycles/${cycle.id}`),
      bruno.post("/api/groups", { cycleId: cycle.id, name: "intruso", weight: 1 }),
      bruno.patch(`/api/groups/${group.id}`, { name: "hack" }),
      bruno.del(`/api/groups/${group.id}`),
      bruno.post("/api/goals", { groupId: group.id, name: "x", target: 1, unit: "u", mode: "count", pointsPerUnit: 1 }),
      bruno.patch(`/api/goals/${goal.id}`, { name: "hack" }),
      bruno.del(`/api/goals/${goal.id}`),
      bruno.patch(`/api/rewards/${reward.id}`, { name: "hack" }),
      bruno.del(`/api/rewards/${reward.id}`),
    ];
    for (const res of await Promise.all(tentativas)) expect(res.status).toBe(404);

    // Bruno pode ter seu próprio ciclo ativo, independente do da Ana.
    await bruno.makeCycle();
    const tree = await ana.get<{ name: string; groups: { goals: unknown[] }[] }>(`/api/cycles/${cycle.id}/tree`);
    expect(tree.body.name).toBe("Ciclo");
    expect(tree.body.groups[0]?.goals).toHaveLength(1);
  });

  it("todas as rotas de cadastro exigem login", async () => {
    for (const path of ["/api/cycles", "/api/rewards"]) {
      expect((await api(path)).status).toBe(401);
    }
    expect((await api("/api/groups", { method: "POST", body: "{}" })).status).toBe(401);
    expect((await api("/api/goals", { method: "POST", body: "{}" })).status).toBe(401);
  });
});
