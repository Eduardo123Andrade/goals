import { describe, expect, it } from "vitest";
import type { DashboardResponse } from "../../shared/dashboard";
import { loginClient } from "../../test/worker-helpers";

describe("GET /api/dashboard/:cycleId", () => {
  it("junta progresso, ritmo, série diária e saldo", async () => {
    const ana = await loginClient("ana@example.com");
    const cycle = await ana.makeCycle({ startDate: "2027-01-01", endDate: "2027-01-10" });
    const livros = await ana.makeGroup(cycle.id, { name: "Livros", weight: 30 });
    const ingles = await ana.makeGroup(cycle.id, { name: "Inglês", weight: 10 });
    const livro = await ana.makeGoal(livros.id, {
      mode: "position",
      target: 100,
      pointsPerUnit: 2,
      completionBonus: 0,
    });
    const aulas = await ana.makeGoal(ingles.id, { target: 2, pointsPerUnit: 15, completionBonus: 100 });
    await ana.post("/api/logs", { goalId: livro.id, date: "2027-01-02", position: 40 });
    await ana.post("/api/logs", { goalId: aulas.id, date: "2027-01-03", amount: 2 });

    const res = await ana.get<DashboardResponse>(`/api/dashboard/${cycle.id}?today=2027-01-05`);
    expect(res.status).toBe(200);
    const d = res.body;
    expect(d.cycle.id).toBe(cycle.id);
    expect(d.today).toBe("2027-01-05");
    expect(d.time).toEqual({ total: 10, elapsed: 5, left: 6, ratio: 0.5 });
    expect(d.groups.map((g) => g.ratio)).toEqual([0.4, 1]);
    expect(d.overall).toBeCloseTo((0.4 * 30 + 1 * 10) / 40);
    expect(d.groups[0]?.goals[0]).toMatchObject({ progress: 40, remaining: 60, perDay: 10, status: "behind" });
    expect(d.groups[1]?.goals[0]).toMatchObject({ completed: true, status: "done" });
    expect(d.series.map((s) => s.points)).toEqual([0, 80, 130, 0, 0]);
    expect(d.cyclePoints).toBe(80 + 30 + 100);
    expect(d.balance).toBe(210);
  });

  it("valida o parâmetro today e isola usuários", async () => {
    const ana = await loginClient("ana@example.com");
    const cycle = await ana.makeCycle();
    expect((await ana.get(`/api/dashboard/${cycle.id}?today=ontem`)).status).toBe(400);
    expect((await ana.get(`/api/dashboard/${cycle.id}`)).status).toBe(200);

    const bruno = await loginClient("bruno@example.com");
    expect((await bruno.get(`/api/dashboard/${cycle.id}`)).status).toBe(404);
  });
});
