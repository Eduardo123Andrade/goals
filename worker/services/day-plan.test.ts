import { describe, expect, it } from "vitest";
import { dayBonusChange, isPlanComplete } from "./day-plan";

const items = [
  { goalId: "leitura", amount: 2 },
  { goalId: "corda", amount: 1 },
];

describe("plano do dia", () => {
  it("cumprido só quando todos os itens alcançam a quantidade", () => {
    expect(isPlanComplete(items, new Map([["leitura", 2]]))).toBe(false);
    expect(
      isPlanComplete(
        items,
        new Map([
          ["leitura", 1],
          ["corda", 1],
        ]),
      ),
    ).toBe(false);
    expect(
      isPlanComplete(
        items,
        new Map([
          ["leitura", 3],
          ["corda", 1],
        ]),
      ),
    ).toBe(true);
    expect(isPlanComplete([], new Map())).toBe(false);
  });

  it("credita uma vez, estorna se deixar de estar cumprido", () => {
    const done = new Map([
      ["leitura", 2],
      ["corda", 1],
    ]);
    expect(dayBonusChange({ bonus: 20, awarded: 0 }, items, done)).toBe("award");
    expect(dayBonusChange({ bonus: 20, awarded: 20 }, items, done)).toBeNull();
    expect(dayBonusChange({ bonus: 20, awarded: 20 }, items, new Map([["leitura", 2]]))).toBe("revoke");
    expect(dayBonusChange({ bonus: 20, awarded: 0 }, items, new Map([["leitura", 2]]))).toBeNull();
  });

  it("bônus zero não credita nada", () => {
    expect(
      dayBonusChange(
        { bonus: 0, awarded: 0 },
        items,
        new Map([
          ["leitura", 2],
          ["corda", 1],
        ]),
      ),
    ).toBeNull();
  });
});
