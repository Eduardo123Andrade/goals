import { describe, expect, it } from "vitest";
import { buildDashboard, type DashboardInput, daysBetween } from "./dashboard";

const cycle = { startDate: "2027-01-01", endDate: "2027-01-10" };

function input(over: Partial<DashboardInput> = {}): DashboardInput {
  return {
    cycle,
    today: "2027-01-05",
    groups: [
      {
        id: "livros",
        name: "Livros",
        icon: null,
        weight: 30,
        goals: [
          { id: "a", name: "A", unit: "páginas", target: 100 },
          { id: "b", name: "B", unit: "páginas", target: 50 },
        ],
      },
      {
        id: "ingles",
        name: "Inglês",
        icon: null,
        weight: 10,
        goals: [{ id: "c", name: "C", unit: "aulas", target: 10 }],
      },
    ],
    daily: [],
    ...over,
  };
}

describe("daysBetween", () => {
  it("conta dias inclusive", () => {
    expect(daysBetween("2027-01-01", "2027-01-01")).toBe(1);
    expect(daysBetween("2027-01-01", "2027-01-10")).toBe(10);
    expect(daysBetween("2027-02-27", "2027-03-01")).toBe(3);
  });
});

describe("buildDashboard — progresso", () => {
  it("meta = progresso/alvo (limitado a 100%); grupo = média das metas; geral = média ponderada pelo peso", () => {
    const d = buildDashboard(
      input({
        daily: [
          { date: "2027-01-02", goalId: "a", amount: 50, points: 100 },
          { date: "2027-01-03", goalId: "b", amount: 80, points: 160 }, // passou do alvo
          { date: "2027-01-03", goalId: "c", amount: 5, points: 75 },
        ],
      }),
    );
    const livros = d.groups[0];
    expect(livros?.goals.map((g) => [g.progress, g.ratio, g.completed])).toEqual([
      [50, 0.5, false],
      [80, 1, true],
    ]);
    expect(livros?.ratio).toBe(0.75);
    expect(d.groups[1]?.ratio).toBe(0.5);
    // (0.75 × 30 + 0.5 × 10) / 40
    expect(d.overall).toBeCloseTo(0.6875);
    expect(d.cyclePoints).toBe(335);
  });

  it("grupos sem metas ficam fora da média; pesos zerados viram média simples", () => {
    const vazio = { id: "x", name: "Vazio", icon: null, weight: 50, goals: [] };
    const d = buildDashboard(
      input({
        groups: [...input().groups, vazio],
        daily: [{ date: "2027-01-02", goalId: "c", amount: 10, points: 0 }],
      }),
    );
    expect(d.overall).toBeCloseTo((0 * 30 + 1 * 10) / 40);

    const semPeso = buildDashboard(
      input({
        groups: input().groups.map((g) => ({ ...g, weight: 0 })),
        daily: [{ date: "2027-01-02", goalId: "c", amount: 10, points: 0 }],
      }),
    );
    expect(semPeso.overall).toBeCloseTo(0.5);
  });

  it("ciclo sem metas tem progresso 0", () => {
    expect(buildDashboard(input({ groups: [] })).overall).toBe(0);
  });
});

describe("buildDashboard — tempo e ritmo", () => {
  it("calcula dias e ritmo necessário contando hoje", () => {
    const d = buildDashboard(input({ daily: [{ date: "2027-01-02", goalId: "a", amount: 40, points: 0 }] }));
    expect(d.time).toEqual({ total: 10, elapsed: 5, left: 6, ratio: 0.5 });
    // faltam 60 páginas em 6 dias (5 a 10 de janeiro)
    expect(d.groups[0]?.goals[0]).toMatchObject({ remaining: 60, perDay: 10 });
  });

  it("indica se a meta está adiantada ou atrasada em relação ao tempo", () => {
    const d = buildDashboard(
      input({
        daily: [
          { date: "2027-01-02", goalId: "a", amount: 60, points: 0 }, // 60% com 50% do tempo
          { date: "2027-01-02", goalId: "b", amount: 10, points: 0 }, // 20%
        ],
      }),
    );
    expect(d.groups[0]?.goals.map((g) => g.status)).toEqual(["ahead", "behind"]);
  });

  it("depois do fim do ciclo não há ritmo; meta concluída tem status done", () => {
    const d = buildDashboard(
      input({ today: "2027-02-01", daily: [{ date: "2027-01-02", goalId: "c", amount: 10, points: 0 }] }),
    );
    expect(d.time).toEqual({ total: 10, elapsed: 10, left: 0, ratio: 1 });
    expect(d.groups[0]?.goals[0]).toMatchObject({ perDay: null, status: "behind" });
    expect(d.groups[1]?.goals[0]).toMatchObject({ perDay: null, status: "done" });
  });

  it("antes do início, tempo decorrido é zero", () => {
    expect(buildDashboard(input({ today: "2026-12-25" })).time).toEqual({ total: 10, elapsed: 0, left: 10, ratio: 0 });
  });
});

describe("buildDashboard — série diária", () => {
  it("um ponto por dia até hoje, com pontos do dia e progresso geral acumulado", () => {
    const d = buildDashboard(
      input({
        today: "2027-01-03",
        daily: [
          { date: "2027-01-01", goalId: "a", amount: 50, points: 100 },
          { date: "2027-01-03", goalId: "c", amount: 10, points: 150 },
          { date: "2027-01-03", goalId: "a", amount: 10, points: 20 },
        ],
      }),
    );
    expect(d.series.map((s) => s.date)).toEqual(["2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(d.series.map((s) => s.points)).toEqual([100, 0, 170]);
    // dia 1: livros = (0.5 + 0)/2 = 0.25 → geral 0.25×30/40
    expect(d.series[0]?.overall).toBeCloseTo(0.1875);
    expect(d.series[1]?.overall).toBeCloseTo(0.1875);
    // dia 3: livros = (0.6+0)/2 = 0.3; inglês = 1 → (9 + 10)/40
    expect(d.series[2]?.overall).toBeCloseTo(0.475);
    expect(d.series[2]?.ideal).toBeCloseTo(0.3);
  });

  it("registros fora do intervalo exibido não quebram a série", () => {
    const d = buildDashboard(
      input({ today: "2027-01-01", daily: [{ date: "2027-01-05", goalId: "a", amount: 10, points: 5 }] }),
    );
    expect(d.series).toHaveLength(1);
    expect(d.groups[0]?.goals[0]?.progress).toBe(10);
  });
});
