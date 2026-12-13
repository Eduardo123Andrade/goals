import { describe, expect, it } from "vitest";
import { planEntry, planUndo, ScoringError } from "./scoring";

const countGoal = { mode: "count" as const, target: 30, pointsPerUnit: 15, completionBonus: 250 };
const bookGoal = { mode: "position" as const, target: 464, pointsPerUnit: 2, completionBonus: 250 };

describe("planEntry — meta de contagem", () => {
  it("soma a quantidade e dá pontos por unidade", () => {
    expect(planEntry(countGoal, { progress: 10, hasBonus: false }, { amount: 2 })).toEqual({
      amount: 2,
      position: null,
      points: 30,
      bonus: null,
      progressAfter: 12,
    });
  });

  it("credita o bônus ao atingir o alvo", () => {
    expect(planEntry(countGoal, { progress: 29, hasBonus: false }, { amount: 1 })).toMatchObject({
      progressAfter: 30,
      bonus: 250,
    });
  });

  it("não credita o bônus duas vezes", () => {
    expect(planEntry(countGoal, { progress: 30, hasBonus: true }, { amount: 1 }).bonus).toBeNull();
  });

  it("passar do alvo continua valendo pontos", () => {
    expect(planEntry(countGoal, { progress: 30, hasBonus: true }, { amount: 3 })).toMatchObject({
      points: 45,
      progressAfter: 33,
    });
  });

  it("meta sem bônus configurado não gera bônus", () => {
    const plan = planEntry({ ...countGoal, completionBonus: 0 }, { progress: 29, hasBonus: false }, { amount: 1 });
    expect(plan.bonus).toBeNull();
  });

  it("exige quantidade positiva e rejeita posição", () => {
    expect(() => planEntry(countGoal, { progress: 0, hasBonus: false }, { amount: 0 })).toThrow(ScoringError);
    expect(() => planEntry(countGoal, { progress: 0, hasBonus: false }, { position: 3 })).toThrow(
      "Informe a quantidade",
    );
  });
});

describe("planEntry — meta de posição", () => {
  it("converte a posição informada na diferença para a anterior", () => {
    expect(planEntry(bookGoal, { progress: 100, hasBonus: false }, { position: 130 })).toEqual({
      amount: 30,
      position: 130,
      points: 60,
      bonus: null,
      progressAfter: 130,
    });
  });

  it("credita o bônus ao chegar na última página", () => {
    expect(planEntry(bookGoal, { progress: 400, hasBonus: false }, { position: 464 }).bonus).toBe(250);
  });

  it("rejeita posição que não avança", () => {
    expect(() => planEntry(bookGoal, { progress: 100, hasBonus: false }, { position: 100 })).toThrow(
      "maior que a atual (100)",
    );
  });

  it("rejeita posição além do alvo", () => {
    expect(() => planEntry(bookGoal, { progress: 100, hasBonus: false }, { position: 465 })).toThrow(
      "não pode passar de 464",
    );
  });

  it("exige posição e rejeita quantidade", () => {
    expect(() => planEntry(bookGoal, { progress: 0, hasBonus: false }, { amount: 5 })).toThrow("Informe a posição");
  });
});

describe("planUndo", () => {
  it("estorna o bônus se a meta deixar de estar concluída", () => {
    expect(planUndo(countGoal, { progress: 30, hasBonus: true }, { amount: 1, isLatest: true })).toEqual({
      revokeBonus: true,
      progressAfter: 29,
    });
  });

  it("mantém o bônus se continuar concluída", () => {
    expect(planUndo(countGoal, { progress: 33, hasBonus: true }, { amount: 3, isLatest: true }).revokeBonus).toBe(
      false,
    );
  });

  it("em meta de contagem, qualquer registro pode ser desfeito", () => {
    expect(planUndo(countGoal, { progress: 10, hasBonus: false }, { amount: 2, isLatest: false })).toEqual({
      revokeBonus: false,
      progressAfter: 8,
    });
  });

  it("em meta de posição, só o registro mais recente pode ser desfeito", () => {
    expect(() => planUndo(bookGoal, { progress: 130, hasBonus: false }, { amount: 30, isLatest: false })).toThrow(
      "só o registro mais recente",
    );
  });
});
