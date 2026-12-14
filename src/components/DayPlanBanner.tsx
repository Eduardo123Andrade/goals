import { Link } from "react-router";
import type { DayPlan } from "../../shared/schemas";
import { formatNumber } from "../lib/format";
import { useDayPlan } from "../lib/queries";

export const itemsDone = (plan: DayPlan) => plan.items.filter((i) => i.done >= i.amount).length;

/** Resumo do plano do dia na tela Registrar, com link para a tela Planejar. */
export function DayPlanBanner({ date }: { date: string }) {
  const plan = useDayPlan(date);
  if (!plan.isSuccess) return null;
  const to = `/planejar?data=${date}`;
  const p = plan.data;
  if (!p) {
    return (
      <p className="plan-banner muted">
        Sem plano para este dia. <Link to={to}>Planejar o dia</Link>
      </p>
    );
  }
  if (p.complete) {
    return (
      <p className="plan-banner done">
        ✅ Plano do dia cumprido{p.awarded > 0 && `: +${formatNumber(p.awarded)} pontos`}.{" "}
        <Link to={to}>Ver plano</Link>
      </p>
    );
  }
  return (
    <p className="plan-banner">
      📋 Plano do dia: {itemsDone(p)} de {p.items.length} {p.items.length === 1 ? "item" : "itens"}
      {p.bonus > 0 && ` · +${formatNumber(p.bonus)} ao cumprir tudo`}. <Link to={to}>Ver plano</Link>
    </p>
  );
}
