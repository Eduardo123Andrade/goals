import { describe, expect, it } from "vitest";
import { type GoalState, planEntry, planUndo, ScoringError } from "./scoring";

const noDeadline = { dueDate: null, earlyBonus: 0 };
const countGoal = { mode: "count" as const, target: 30, pointsPerUnit: 15, completionBonus: 250, ...noDeadline };
const bookGoal = { mode: "position" as const, target: 464, pointsPerUnit: 2, completionBonus: 250, ...noDeadline };
const weekGoal = {
  mode: "count" as const,
  target: 7,
  pointsPerUnit: 3,
  completionBonus: 3,
  dueDate: "2026-12-17",
  earlyBonus: 2,
};

const st = (progress: number, hasBonus = false, hasEarlyBonus = false): GoalState => ({
  progress,
  hasBonus,
  hasEarlyBonus,
});
const day = "2026-12-11";

describe("planEntry — meta de contagem", () => {
  it("soma a quantidade e dá pontos por unidade", () => {
    expect(planEntry(countGoal, st(10), { amount: 2, date: day })).toEqual({
      amount: 2,
      position: null,
      points: 30,
      bonus: null,
      earlyBonus: null,
      progressAfter: 12,
    });
  });

  it("credita o bônus ao atingir o alvo", () => {
    expect(planEntry(countGoal, st(29), { amount: 1, date: day })).toMatchObject({ progressAfter: 30, bonus: 250 });
  });

  it("não credita o bônus duas vezes", () => {
    expect(planEntry(countGoal, st(30, true), { amount: 1, date: day }).bonus).toBeNull();
  });

  it("passar do alvo continua valendo pontos", () => {
    expect(planEntry(countGoal, st(30, true), { amount: 3, date: day })).toMatchObject({
      points: 45,
      progressAfter: 33,
    });
  });

  it("meta sem bônus configurado não gera bônus", () => {
    const plan = planEntry({ ...countGoal, completionBonus: 0 }, st(29), { amount: 1, date: day });
    expect(plan.bonus).toBeNull();
  });

  it("exige quantidade positiva e rejeita posição", () => {
    expect(() => planEntry(countGoal, st(0), { amount: 0, date: day })).toThrow(ScoringError);
    expect(() => planEntry(countGoal, st(0), { position: 3, date: day })).toThrow("Informe a quantidade");
  });
});

describe("planEntry — meta de posição", () => {
  it("converte a posição informada na diferença para a anterior", () => {
    expect(planEntry(bookGoal, st(100), { position: 130, date: day })).toEqual({
      amount: 30,
      position: 130,
      points: 60,
      bonus: null,
      earlyBonus: null,
      progressAfter: 130,
    });
  });

  it("credita o bônus ao chegar na última página", () => {
    expect(planEntry(bookGoal, st(400), { position: 464, date: day }).bonus).toBe(250);
  });

  it("rejeita posição que não avança", () => {
    expect(() => planEntry(bookGoal, st(100), { position: 100, date: day })).toThrow("maior que a atual (100)");
  });

  it("rejeita posição além do alvo", () => {
    expect(() => planEntry(bookGoal, st(100), { position: 465, date: day })).toThrow("não pode passar de 464");
  });

  it("exige posição e rejeita quantidade", () => {
    expect(() => planEntry(bookGoal, st(0), { amount: 5, date: day })).toThrow("Informe a posição");
  });
});

describe("planEntry — bônus antecipado", () => {
  it("credita quando conclui antes do prazo", () => {
    expect(planEntry(weekGoal, st(6), { amount: 1, date: "2026-12-16" })).toMatchObject({ bonus: 3, earlyBonus: 2 });
  });

  it("não credita quando conclui no próprio dia do prazo", () => {
    expect(planEntry(weekGoal, st(6), { amount: 1, date: "2026-12-17" })).toMatchObject({ bonus: 3, earlyBonus: null });
  });

  it("não credita depois do prazo", () => {
    expect(planEntry(weekGoal, st(6), { amount: 1, date: "2026-12-20" }).earlyBonus).toBeNull();
  });

  it("não credita sem concluir, mesmo antes do prazo", () => {
    expect(planEntry(weekGoal, st(2), { amount: 1, date: "2026-12-12" }).earlyBonus).toBeNull();
  });

  it("não credita duas vezes", () => {
    expect(planEntry(weekGoal, st(6, false, true), { amount: 1, date: "2026-12-16" }).earlyBonus).toBeNull();
  });

  it("meta sem prazo ou com bônus zero não gera bônus antecipado", () => {
    expect(planEntry({ ...weekGoal, dueDate: null }, st(6), { amount: 1, date: day }).earlyBonus).toBeNull();
    expect(planEntry({ ...weekGoal, earlyBonus: 0 }, st(6), { amount: 1, date: day }).earlyBonus).toBeNull();
  });
});

describe("planUndo", () => {
  it("estorna o bônus se a meta deixar de estar concluída", () => {
    expect(planUndo(countGoal, st(30, true), { amount: 1, isLatest: true })).toEqual({
      revokeBonus: true,
      revokeEarlyBonus: false,
      progressAfter: 29,
    });
  });

  it("estorna também o bônus antecipado", () => {
    expect(planUndo(weekGoal, st(7, true, true), { amount: 1, isLatest: true })).toMatchObject({
      revokeBonus: true,
      revokeEarlyBonus: true,
    });
  });

  it("mantém os bônus se continuar concluída", () => {
    expect(planUndo(countGoal, st(33, true, true), { amount: 3, isLatest: true })).toMatchObject({
      revokeBonus: false,
      revokeEarlyBonus: false,
    });
  });

  it("em meta de contagem, qualquer registro pode ser desfeito", () => {
    expect(planUndo(countGoal, st(10), { amount: 2, isLatest: false })).toEqual({
      revokeBonus: false,
      revokeEarlyBonus: false,
      progressAfter: 8,
    });
  });

  it("em meta de posição, só o registro mais recente pode ser desfeito", () => {
    expect(() => planUndo(bookGoal, st(130), { amount: 30, isLatest: false })).toThrow("só o registro mais recente");
  });
});
