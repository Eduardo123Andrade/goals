/**
 * Plano do dia — regras puras, sem banco.
 *
 * - Um item está cumprido quando a soma dos registros de progresso da meta naquela data
 *   alcança a quantidade planejada.
 * - O plano está cumprido quando tem itens e todos estão cumpridos; aí o bônus fixo do dia é
 *   creditado uma vez. Se um "desfazer" deixar algum item abaixo, o bônus é estornado.
 */

export type PlanItem = { goalId: string; amount: number };

/** `done` é a quantidade registrada por meta na data do plano. */
export function isPlanComplete(items: PlanItem[], done: Map<string, number>) {
  return items.length > 0 && items.every((i) => (done.get(i.goalId) ?? 0) >= i.amount);
}

/** O que muda no bônus do dia depois de um registro ou de um desfazer. */
export function dayBonusChange(
  plan: { bonus: number; awarded: number },
  items: PlanItem[],
  done: Map<string, number>,
): "award" | "revoke" | null {
  const complete = isPlanComplete(items, done);
  if (complete && plan.awarded === 0 && plan.bonus > 0) return "award";
  if (!complete && plan.awarded > 0) return "revoke";
  return null;
}
