import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { CycleTree, LogCreated, LogEntry, Points } from "../../shared/schemas";
import { loginClient } from "../../test/worker-helpers";

async function setup(email = "ana@example.com") {
  const ana = await loginClient(email);
  const cycle = await ana.makeCycle({ startDate: "2027-01-01", endDate: "2027-03-31" });
  const group = await ana.makeGroup(cycle.id);
  const aulas = await ana.makeGoal(group.id, {
    name: "Aulas",
    mode: "count",
    target: 3,
    pointsPerUnit: 15,
    completionBonus: 250,
  });
  const livro = await ana.makeGoal(group.id, {
    name: "Livro",
    mode: "position",
    unit: "páginas",
    target: 100,
    pointsPerUnit: 2,
    completionBonus: 100,
  });
  return { ana, cycle, aulas, livro };
}

const points = async (c: Awaited<ReturnType<typeof loginClient>>) => (await c.get<Points>("/api/points")).body;

describe("registrar progresso", () => {
  it("contagem: grava pontos e atualiza o progresso na árvore", async () => {
    const { ana, cycle, aulas } = await setup();
    const res = await ana.post<LogCreated>("/api/logs", { goalId: aulas.id, date: "2027-01-10", amount: 2 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      log: { kind: "progress", amount: 2, points: 30, position: null, date: "2027-01-10" },
      bonus: null,
      progress: 2,
      completed: false,
    });
    expect(await points(ana)).toEqual({ earned: 30, spent: 0, balance: 30 });

    const tree = await ana.get<CycleTree>(`/api/cycles/${cycle.id}/tree`);
    expect(tree.body.groups[0]?.goals.find((g) => g.id === aulas.id)).toMatchObject({ progress: 2, completed: false });
  });

  it("concluir a meta credita o bônus uma única vez", async () => {
    const { ana, aulas } = await setup();
    await ana.post("/api/logs", { goalId: aulas.id, date: "2027-01-10", amount: 2 });
    const done = await ana.post<LogCreated>("/api/logs", { goalId: aulas.id, date: "2027-01-11", amount: 1 });
    expect(done.body).toMatchObject({ bonus: { kind: "bonus", points: 250 }, completed: true, progress: 3 });
    const extra = await ana.post<LogCreated>("/api/logs", { goalId: aulas.id, date: "2027-01-12", amount: 1 });
    expect(extra.body.bonus).toBeNull();
    expect(await points(ana)).toMatchObject({ earned: 4 * 15 + 250 });
  });

  it("posição: converte página atual em páginas lidas", async () => {
    const { ana, livro } = await setup();
    await ana.post("/api/logs", { goalId: livro.id, date: "2027-01-10", position: 40 });
    const res = await ana.post<LogCreated>("/api/logs", { goalId: livro.id, date: "2027-01-11", position: 55 });
    expect(res.body.log).toMatchObject({ amount: 15, position: 55, points: 30 });

    const back = await ana.post("/api/logs", { goalId: livro.id, date: "2027-01-12", position: 50 });
    expect(back.status).toBe(400);
    expect(back.body).toMatchObject({ error: { code: "invalid_entry", message: expect.stringContaining("(55)") } });
  });

  it("valida entrada, data dentro do ciclo e ciclo ativo", async () => {
    const { ana, cycle, aulas, livro } = await setup();
    expect((await ana.post("/api/logs", { goalId: aulas.id, date: "2027-01-10" })).status).toBe(400);
    expect((await ana.post("/api/logs", { goalId: aulas.id, date: "2027-01-10", amount: 1, position: 1 })).status).toBe(
      400,
    );
    expect((await ana.post("/api/logs", { goalId: livro.id, date: "2027-01-10", amount: 5 })).body).toMatchObject({
      error: { message: expect.stringContaining("posição") },
    });
    const fora = await ana.post("/api/logs", { goalId: aulas.id, date: "2027-04-01", amount: 1 });
    expect(fora.body).toMatchObject({ error: { fields: { date: expect.stringContaining("2027-03-31") } } });

    await ana.post(`/api/cycles/${cycle.id}/close`);
    expect((await ana.post("/api/logs", { goalId: aulas.id, date: "2027-01-10", amount: 1 })).status).toBe(409);
  });

  it("lista os registros do ciclo, filtrando por data, mais recentes primeiro", async () => {
    const { ana, cycle, aulas, livro } = await setup();
    await ana.post("/api/logs", { goalId: aulas.id, date: "2027-01-10", amount: 1 });
    await ana.post("/api/logs", { goalId: livro.id, date: "2027-01-10", position: 10 });
    await ana.post("/api/logs", { goalId: aulas.id, date: "2027-01-11", amount: 1 });

    const doDia = await ana.get<LogEntry[]>(`/api/logs?cycleId=${cycle.id}&date=2027-01-10`);
    expect(doDia.body.map((l) => l.goalId)).toEqual([livro.id, aulas.id]);
    expect((await ana.get<LogEntry[]>(`/api/logs?cycleId=${cycle.id}`)).body).toHaveLength(3);
    expect((await ana.get("/api/logs")).status).toBe(400);
  });

  it("não deixa mudar o tipo de uma meta que já tem registros", async () => {
    const { ana, aulas } = await setup();
    await ana.post("/api/logs", { goalId: aulas.id, date: "2027-01-10", amount: 1 });
    expect((await ana.patch(`/api/goals/${aulas.id}`, { mode: "position" })).status).toBe(409);
    expect((await ana.patch(`/api/goals/${aulas.id}`, { pointsPerUnit: 20 })).status).toBe(200);
  });

  it("mudar os pontos da meta não altera pontos já ganhos", async () => {
    const { ana, aulas } = await setup();
    await ana.post("/api/logs", { goalId: aulas.id, date: "2027-01-10", amount: 1 });
    await ana.patch(`/api/goals/${aulas.id}`, { pointsPerUnit: 100 });
    expect(await points(ana)).toMatchObject({ earned: 15 });
  });
});

describe("desfazer registro", () => {
  it("remove os pontos e estorna o bônus se a meta deixar de estar concluída", async () => {
    const { ana, aulas } = await setup();
    await ana.post("/api/logs", { goalId: aulas.id, date: "2027-01-10", amount: 2 });
    const done = await ana.post<LogCreated>("/api/logs", { goalId: aulas.id, date: "2027-01-11", amount: 1 });
    expect(await points(ana)).toMatchObject({ earned: 45 + 250 });

    const undo = await ana.del(`/api/logs/${done.body.log.id}`);
    expect(undo.body).toEqual({ revokedBonus: true, revokedDayBonus: false, progress: 2 });
    expect(await points(ana)).toMatchObject({ earned: 30 });

    // Concluir de novo credita o bônus novamente (não ficou duplicado nem perdido).
    const again = await ana.post<LogCreated>("/api/logs", { goalId: aulas.id, date: "2027-01-12", amount: 1 });
    expect(again.body.bonus?.points).toBe(250);
  });

  it("posição: só o registro mais recente pode ser desfeito", async () => {
    const { ana, livro } = await setup();
    const first = await ana.post<LogCreated>("/api/logs", { goalId: livro.id, date: "2027-01-10", position: 20 });
    const second = await ana.post<LogCreated>("/api/logs", { goalId: livro.id, date: "2027-01-11", position: 30 });
    expect((await ana.del(`/api/logs/${first.body.log.id}`)).status).toBe(400);
    expect((await ana.del(`/api/logs/${second.body.log.id}`)).body).toEqual({
      revokedBonus: false,
      revokedDayBonus: false,
      progress: 20,
    });
    expect((await ana.del(`/api/logs/${first.body.log.id}`)).status).toBe(200);
  });

  it("registros no mesmo milissegundo: o mais recente é o último inserido", async () => {
    const { ana, livro } = await setup();
    const first = await ana.post<LogCreated>("/api/logs", { goalId: livro.id, date: "2027-01-10", position: 20 });
    const second = await ana.post<LogCreated>("/api/logs", { goalId: livro.id, date: "2027-01-10", position: 30 });
    await env.DB.prepare("UPDATE logs SET created_at = 1000").run();
    expect((await ana.del(`/api/logs/${first.body.log.id}`)).status).toBe(400);
    expect((await ana.del(`/api/logs/${second.body.log.id}`)).status).toBe(200);
  });

  it("bônus não pode ser apagado diretamente", async () => {
    const { ana, aulas } = await setup();
    const done = await ana.post<LogCreated>("/api/logs", { goalId: aulas.id, date: "2027-01-10", amount: 3 });
    expect((await ana.del(`/api/logs/${done.body.bonus?.id}`)).status).toBe(400);
  });
});

describe("bônus antes do prazo", () => {
  async function semana() {
    const ana = await loginClient("ana@example.com");
    const cycle = await ana.makeCycle({ startDate: "2027-01-01", endDate: "2027-03-31" });
    const group = await ana.makeGroup(cycle.id);
    const goal = await ana.makeGoal(group.id, {
      name: "Semana 1",
      target: 7,
      unit: "dias",
      pointsPerUnit: 3,
      completionBonus: 3,
      dueDate: "2027-01-07",
      earlyBonus: 2,
    });
    return { ana, goal };
  }

  it("concluir antes do prazo credita os dois bônus", async () => {
    const { ana, goal } = await semana();
    await ana.post("/api/logs", { goalId: goal.id, date: "2027-01-01", amount: 6 });
    const done = await ana.post<LogCreated>("/api/logs", { goalId: goal.id, date: "2027-01-06", amount: 1 });
    expect(done.body).toMatchObject({
      bonus: { kind: "bonus", points: 3 },
      earlyBonus: { kind: "early_bonus", points: 2, amount: 0 },
      completed: true,
    });
    expect(await points(ana)).toMatchObject({ earned: 21 + 3 + 2 });
    expect((await ana.del(`/api/logs/${done.body.earlyBonus?.id}`)).status).toBe(400);
  });

  it("concluir no dia do prazo não credita o bônus antecipado", async () => {
    const { ana, goal } = await semana();
    const done = await ana.post<LogCreated>("/api/logs", { goalId: goal.id, date: "2027-01-07", amount: 7 });
    expect(done.body).toMatchObject({ bonus: { points: 3 }, earlyBonus: null });
  });

  it("desfazer estorna os dois bônus e concluir de novo credita outra vez", async () => {
    const { ana, goal } = await semana();
    const done = await ana.post<LogCreated>("/api/logs", { goalId: goal.id, date: "2027-01-03", amount: 7 });
    expect((await ana.del(`/api/logs/${done.body.log.id}`)).body).toEqual({
      revokedBonus: true,
      revokedDayBonus: false,
      progress: 0,
    });
    expect(await points(ana)).toMatchObject({ earned: 0 });
    const again = await ana.post<LogCreated>("/api/logs", { goalId: goal.id, date: "2027-01-04", amount: 7 });
    expect(again.body.earlyBonus?.points).toBe(2);
  });
});

describe("bloqueio depois do prazo", () => {
  async function semana(lockAfterDue: boolean) {
    const ana = await loginClient("ana@example.com");
    const cycle = await ana.makeCycle({ startDate: "2027-01-01", endDate: "2027-03-31" });
    const group = await ana.makeGroup(cycle.id);
    const goal = await ana.makeGoal(group.id, { name: "Leitura", target: 14, dueDate: "2027-01-07", lockAfterDue });
    return { ana, goal };
  }

  it("aceita até o dia do prazo e recusa depois", async () => {
    const { ana, goal } = await semana(true);
    expect(goal).toMatchObject({ lockAfterDue: true });
    expect((await ana.post("/api/logs", { goalId: goal.id, date: "2027-01-07", amount: 2 })).status).toBe(201);
    const late = await ana.post("/api/logs", { goalId: goal.id, date: "2027-01-08", amount: 1 });
    expect(late.status).toBe(409);
    expect(late.body).toMatchObject({ error: { code: "deadline_passed", fields: { date: expect.any(String) } } });
    expect(await points(ana)).toMatchObject({ earned: 2 * 15 });
  });

  it("sem bloqueio, o prazo só orienta e registros depois dele valem", async () => {
    const { ana, goal } = await semana(false);
    expect((await ana.post("/api/logs", { goalId: goal.id, date: "2027-01-20", amount: 1 })).status).toBe(201);
  });

  it("bloqueio sem prazo não tem efeito; ligar depois passa a valer", async () => {
    const ana = await loginClient("ana@example.com");
    const cycle = await ana.makeCycle({ startDate: "2027-01-01", endDate: "2027-03-31" });
    const group = await ana.makeGroup(cycle.id);
    const goal = await ana.makeGoal(group.id, { lockAfterDue: true });
    expect((await ana.post("/api/logs", { goalId: goal.id, date: "2027-03-01", amount: 1 })).status).toBe(201);
    await ana.patch(`/api/goals/${goal.id}`, { dueDate: "2027-02-01" });
    expect((await ana.post("/api/logs", { goalId: goal.id, date: "2027-03-02", amount: 1 })).status).toBe(409);
  });
});

describe("início da meta", () => {
  async function semana2() {
    const ana = await loginClient("ana@example.com");
    const cycle = await ana.makeCycle({ startDate: "2027-01-01", endDate: "2027-03-31" });
    const group = await ana.makeGroup(cycle.id);
    const goal = await ana.makeGoal(group.id, {
      name: "Semana 2",
      target: 14,
      startDate: "2027-01-08",
      dueDate: "2027-01-14",
      lockAfterDue: true,
    });
    return { ana, goal };
  }

  it("recusa registros antes do início e aceita a partir dele", async () => {
    const { ana, goal } = await semana2();
    expect(goal).toMatchObject({ startDate: "2027-01-08" });
    const early = await ana.post("/api/logs", { goalId: goal.id, date: "2027-01-07", amount: 1 });
    expect(early.status).toBe(409);
    expect(early.body).toMatchObject({ error: { code: "not_started", fields: { date: expect.any(String) } } });
    expect((await ana.post("/api/logs", { goalId: goal.id, date: "2027-01-08", amount: 1 })).status).toBe(201);
    expect((await ana.post("/api/logs", { goalId: goal.id, date: "2027-01-15", amount: 1 })).status).toBe(409);
  });

  it("início depois do prazo é recusado ao criar e ao editar", async () => {
    const { ana, goal } = await semana2();
    const bad = await ana.patch(`/api/goals/${goal.id}`, { startDate: "2027-01-20" });
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ error: { fields: { startDate: expect.any(String) } } });
    const badDue = await ana.patch(`/api/goals/${goal.id}`, { dueDate: "2027-01-05" });
    expect(badDue.status).toBe(400);
  });
});

describe("isolamento", () => {
  it("um usuário não registra, lista nem desfaz nas metas de outro", async () => {
    const { ana, cycle, aulas } = await setup();
    const log = await ana.post<LogCreated>("/api/logs", { goalId: aulas.id, date: "2027-01-10", amount: 1 });
    const bruno = await loginClient("bruno@example.com");

    expect((await bruno.post("/api/logs", { goalId: aulas.id, date: "2027-01-10", amount: 1 })).status).toBe(404);
    expect((await bruno.get(`/api/logs?cycleId=${cycle.id}`)).status).toBe(404);
    expect((await bruno.del(`/api/logs/${log.body.log.id}`)).status).toBe(404);
    expect(await points(bruno)).toEqual({ earned: 0, spent: 0, balance: 0 });
    expect(await points(ana)).toMatchObject({ earned: 15 });
  });
});
