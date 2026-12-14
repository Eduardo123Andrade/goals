import { describe, expect, it } from "vitest";
import type { DayPlan, LogCreated, LogUndone, Points } from "../../shared/schemas";
import { loginClient } from "../../test/worker-helpers";

type Client = Awaited<ReturnType<typeof loginClient>>;

async function setup(email = "ana@example.com") {
  const ana = await loginClient(email);
  const cycle = await ana.makeCycle({ startDate: "2027-01-01", endDate: "2027-03-31" });
  const group = await ana.makeGroup(cycle.id);
  const leitura = await ana.makeGoal(group.id, { name: "Leitura", target: 14, unit: "leituras", pointsPerUnit: 10 });
  const corda = await ana.makeGoal(group.id, { name: "Corda", target: 4, unit: "treinos", pointsPerUnit: 20 });
  const livro = await ana.makeGoal(group.id, {
    name: "Livro",
    mode: "position",
    target: 100,
    unit: "páginas",
    pointsPerUnit: 1,
  });
  return { ana, cycle, group, leitura, corda, livro };
}

const points = async (c: Client) => (await c.get<Points>("/api/points")).body;
const DAY = "2027-01-10";

describe("plano do dia", () => {
  it("salva o plano com o bônus das configurações e mostra o andamento", async () => {
    const { ana, leitura, corda } = await setup();
    expect((await ana.get("/api/settings")).body).toEqual({ dailyPlanBonus: 20 });
    expect((await ana.get(`/api/plans/${DAY}`)).body).toBeNull();

    await ana.patch("/api/settings", { dailyPlanBonus: 30 });
    const res = await ana.put<DayPlan>(`/api/plans/${DAY}`, {
      items: [
        { goalId: leitura.id, amount: 2 },
        { goalId: corda.id, amount: 1 },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      date: DAY,
      bonus: 30,
      awarded: 0,
      locked: false,
      complete: false,
      items: [
        { goalId: leitura.id, goalName: "Leitura", unit: "leituras", amount: 2, done: 0 },
        { goalId: corda.id, goalName: "Corda", amount: 1, done: 0 },
      ],
    });

    // Antes do primeiro registro, dá para trocar o plano inteiro.
    const edited = await ana.put<DayPlan>(`/api/plans/${DAY}`, { items: [{ goalId: corda.id, amount: 2 }] });
    expect(edited.body.items).toHaveLength(1);
  });

  it("cumprir todos os itens credita o bônus uma vez; desfazer estorna", async () => {
    const { ana, leitura, corda } = await setup();
    await ana.put(`/api/plans/${DAY}`, {
      items: [
        { goalId: leitura.id, amount: 2 },
        { goalId: corda.id, amount: 1 },
      ],
    });
    const first = await ana.post<LogCreated>("/api/logs", { goalId: leitura.id, date: DAY, amount: 2 });
    expect(first.body.dayBonus).toBeNull();
    // Registro em outro dia não conta para o plano.
    await ana.post("/api/logs", { goalId: corda.id, date: "2027-01-11", amount: 1 });
    const last = await ana.post<LogCreated>("/api/logs", { goalId: corda.id, date: DAY, amount: 1 });
    expect(last.body.dayBonus).toBe(20);
    expect(await points(ana)).toMatchObject({ earned: 20 + 20 + 20 + 20 });
    const extra = await ana.post<LogCreated>("/api/logs", { goalId: leitura.id, date: DAY, amount: 1 });
    expect(extra.body.dayBonus).toBeNull();

    const plan = (await ana.get<DayPlan>(`/api/plans/${DAY}`)).body;
    expect(plan).toMatchObject({ complete: true, awarded: 20, locked: true });

    // Desfazer a leitura extra mantém o plano cumprido; desfazer a corda estorna.
    expect((await ana.del(`/api/logs/${extra.body.log.id}`)).body).toMatchObject({ revokedDayBonus: false });
    const undo = await ana.del(`/api/logs/${last.body.log.id}`);
    expect(undo.body as LogUndone).toMatchObject({ revokedDayBonus: true });
    expect((await ana.get<DayPlan>(`/api/plans/${DAY}`)).body).toMatchObject({ complete: false, awarded: 0 });
    // Sobram a leitura (20) e a corda do dia 11 (20).
    expect(await points(ana)).toMatchObject({ earned: 20 + 20 });

    // Cumprir de novo credita outra vez.
    const again = await ana.post<LogCreated>("/api/logs", { goalId: corda.id, date: DAY, amount: 1 });
    expect(again.body.dayBonus).toBe(20);
  });

  it("trava no primeiro registro do dia, mesmo de meta fora do plano", async () => {
    const { ana, leitura, corda } = await setup();
    await ana.put(`/api/plans/${DAY}`, { items: [{ goalId: leitura.id, amount: 2 }] });
    await ana.post("/api/logs", { goalId: corda.id, date: DAY, amount: 1 });
    const edit = await ana.put(`/api/plans/${DAY}`, { items: [{ goalId: leitura.id, amount: 1 }] });
    expect(edit.status).toBe(409);
    expect(edit.body).toMatchObject({ error: { code: "plan_locked" } });
    expect((await ana.del(`/api/plans/${DAY}`)).status).toBe(409);
    expect((await ana.get<DayPlan>(`/api/plans/${DAY}`)).body.locked).toBe(true);
  });

  it("não cria plano para um dia que já tem registros", async () => {
    const { ana, leitura } = await setup();
    await ana.post("/api/logs", { goalId: leitura.id, date: DAY, amount: 1 });
    const res = await ana.put(`/api/plans/${DAY}`, { items: [{ goalId: leitura.id, amount: 2 }] });
    expect(res.status).toBe(409);
  });

  it("valida as metas do plano", async () => {
    const { ana, group, leitura, livro } = await setup();
    const semana = await ana.makeGoal(group.id, {
      name: "Semana 2",
      startDate: "2027-01-15",
      dueDate: "2027-01-21",
      lockAfterDue: true,
    });
    const vencida = await ana.makeGoal(group.id, { name: "Semana 0", dueDate: "2027-01-07", lockAfterDue: true });
    const feita = await ana.makeGoal(group.id, { name: "Feita", target: 1 });
    await ana.post("/api/logs", { goalId: feita.id, date: "2027-01-02", amount: 1 });
    await ana.post("/api/logs", { goalId: livro.id, date: "2027-01-02", position: 95 });

    const put = (items: { goalId: string; amount: number }[]) => ana.put(`/api/plans/${DAY}`, { items });
    expect((await put([])).status).toBe(400);
    expect(
      (
        await put([
          { goalId: leitura.id, amount: 1 },
          { goalId: leitura.id, amount: 2 },
        ])
      ).status,
    ).toBe(400);
    const bad = await put([
      { goalId: semana.id, amount: 1 },
      { goalId: vencida.id, amount: 1 },
      { goalId: feita.id, amount: 1 },
      { goalId: livro.id, amount: 10 },
    ]);
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({
      error: {
        fields: {
          "items.0.goalId": expect.stringContaining("só começa"),
          "items.1.goalId": expect.stringContaining("prazo terminou"),
          "items.2.goalId": expect.stringContaining("já concluída"),
          "items.3.amount": expect.stringContaining("faltam só 5"),
        },
      },
    });
    expect((await ana.put("/api/plans/10-01-2027", { items: [{ goalId: leitura.id, amount: 1 }] })).status).toBe(400);
  });

  it("apagar o plano antes do primeiro registro", async () => {
    const { ana, leitura } = await setup();
    await ana.put(`/api/plans/${DAY}`, { items: [{ goalId: leitura.id, amount: 1 }] });
    expect((await ana.del(`/api/plans/${DAY}`)).status).toBe(204);
    expect((await ana.get(`/api/plans/${DAY}`)).body).toBeNull();
    expect((await ana.del(`/api/plans/${DAY}`)).status).toBe(404);
  });

  it("não deixa desfazer se o bônus do dia já foi gasto", async () => {
    const { ana, leitura } = await setup();
    await ana.patch("/api/settings", { dailyPlanBonus: 100 });
    await ana.put(`/api/plans/${DAY}`, { items: [{ goalId: leitura.id, amount: 1 }] });
    const log = await ana.post<LogCreated>("/api/logs", { goalId: leitura.id, date: DAY, amount: 1 });
    const reward = await ana.makeReward({ cost: 100 });
    expect((await ana.post("/api/redemptions", { rewardId: reward.id })).status).toBe(201);
    expect((await ana.del(`/api/logs/${log.body.log.id}`)).status).toBe(409);
  });

  it("isolamento: outro usuário não vê nem usa as metas de alguém", async () => {
    const { ana, leitura } = await setup();
    await ana.put(`/api/plans/${DAY}`, { items: [{ goalId: leitura.id, amount: 1 }] });
    const bia = await loginClient("bia@example.com");
    expect((await bia.get(`/api/plans/${DAY}`)).body).toBeNull();
    expect((await bia.put(`/api/plans/${DAY}`, { items: [{ goalId: leitura.id, amount: 1 }] })).status).toBe(404);
    expect((await bia.get("/api/settings")).body).toEqual({ dailyPlanBonus: 20 });
  });
});
