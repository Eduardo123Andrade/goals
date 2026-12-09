import { describe, expect, it } from "vitest";
import type { LogCreated, Points, Redemption } from "../../shared/schemas";
import { loginClient } from "../../test/worker-helpers";

/** Usuária com `earned` pontos (1 ponto por unidade, sem bônus). */
async function comPontos(earned: number, email = "ana@example.com") {
  const ana = await loginClient(email);
  const cycle = await ana.makeCycle({ startDate: "2027-01-01", endDate: "2027-12-31" });
  const group = await ana.makeGroup(cycle.id);
  const goal = await ana.makeGoal(group.id, { target: 1_000_000, pointsPerUnit: 1, completionBonus: 0 });
  const log = earned
    ? await ana.post<LogCreated>("/api/logs", { goalId: goal.id, date: "2027-01-10", amount: earned })
    : null;
  return { ana, goal, logId: log?.body.log.id };
}

const saldo = async (c: Awaited<ReturnType<typeof loginClient>>) => (await c.get<Points>("/api/points")).body;

describe("resgates", () => {
  it("resgatar desconta do saldo e entra no histórico com nome e custo copiados", async () => {
    const { ana } = await comPontos(1000);
    const cafe = await ana.makeReward({ name: "Café", cost: 300, icon: "☕" });

    const res = await ana.post<Redemption>("/api/redemptions", { rewardId: cafe.id });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ rewardId: cafe.id, name: "Café", icon: "☕", cost: 300 });
    expect(await saldo(ana)).toEqual({ earned: 1000, spent: 300, balance: 700 });

    // Editar ou apagar a recompensa não altera o histórico.
    await ana.patch(`/api/rewards/${cafe.id}`, { name: "Café caro", cost: 900 });
    await ana.del(`/api/rewards/${cafe.id}`);
    const hist = await ana.get<Redemption[]>("/api/redemptions");
    expect(hist.body).toEqual([expect.objectContaining({ name: "Café", cost: 300, rewardId: null })]);
    expect(await saldo(ana)).toMatchObject({ balance: 700 });
  });

  it("não deixa resgatar sem saldo", async () => {
    const { ana } = await comPontos(299);
    const cafe = await ana.makeReward({ cost: 300 });
    const res = await ana.post("/api/redemptions", { rewardId: cafe.id });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: { message: "Saldo insuficiente para esta recompensa" } });
    expect(await saldo(ana)).toMatchObject({ spent: 0, balance: 299 });
  });

  it("resgates simultâneos nunca deixam o saldo negativo", async () => {
    const { ana } = await comPontos(1000);
    const item = await ana.makeReward({ cost: 300 });
    const results = await Promise.all(
      Array.from({ length: 6 }, () => ana.post("/api/redemptions", { rewardId: item.id })),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(3);
    expect(results.filter((r) => r.status === 409)).toHaveLength(3);
    expect(await saldo(ana)).toEqual({ earned: 1000, spent: 900, balance: 100 });
  });

  it("recompensa oculta não pode ser resgatada", async () => {
    const { ana } = await comPontos(1000);
    const item = await ana.makeReward({ cost: 10, active: false });
    expect((await ana.post("/api/redemptions", { rewardId: item.id })).status).toBe(409);
  });

  it("desfazer resgate devolve os pontos", async () => {
    const { ana } = await comPontos(500);
    const item = await ana.makeReward({ cost: 500 });
    const r = await ana.post<Redemption>("/api/redemptions", { rewardId: item.id });
    expect((await ana.del(`/api/redemptions/${r.body.id}`)).status).toBe(204);
    expect(await saldo(ana)).toMatchObject({ balance: 500 });
    expect((await ana.get<Redemption[]>("/api/redemptions")).body).toEqual([]);
  });

  it("não deixa desfazer um registro cujos pontos já foram gastos", async () => {
    const { ana, logId } = await comPontos(500);
    const item = await ana.makeReward({ cost: 400 });
    const r = await ana.post<Redemption>("/api/redemptions", { rewardId: item.id });

    const undo = await ana.del(`/api/logs/${logId}`);
    expect(undo.status).toBe(409);
    expect(undo.body).toMatchObject({ error: { message: expect.stringContaining("já foi gasta") } });

    await ana.del(`/api/redemptions/${r.body.id}`);
    expect((await ana.del(`/api/logs/${logId}`)).status).toBe(200);
    expect(await saldo(ana)).toEqual({ earned: 0, spent: 0, balance: 0 });
  });

  it("isolamento: não resgata recompensa alheia nem usa o saldo de outro", async () => {
    const { ana } = await comPontos(1000);
    const item = await ana.makeReward({ cost: 100 });
    const r = await ana.post<Redemption>("/api/redemptions", { rewardId: item.id });
    const { ana: bruno } = await comPontos(0, "bruno@example.com");
    const deBruno = await bruno.makeReward({ cost: 100 });

    expect((await bruno.post("/api/redemptions", { rewardId: item.id })).status).toBe(404);
    expect((await bruno.post("/api/redemptions", { rewardId: deBruno.id })).status).toBe(409);
    expect((await bruno.del(`/api/redemptions/${r.body.id}`)).status).toBe(404);
    expect((await bruno.get<Redemption[]>("/api/redemptions")).body).toEqual([]);
  });
});
