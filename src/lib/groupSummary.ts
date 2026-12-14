import { isBeforeStart, isLockedOn } from "../../shared/deadline";
import type { GoalWithProgress } from "../../shared/schemas";
import { daysBetween } from "./date";

export type GroupSummary = {
  /** Média do progresso das metas (cada uma limitada a 100%), como no Painel. */
  ratio: number;
  done: number;
  total: number;
  completed: boolean;
  /** Metas abertas cujo prazo com bloqueio já passou na data escolhida. */
  expired: number;
  /** Nada mais a registrar: cada meta está concluída ou com o prazo encerrado. */
  closed: boolean;
  /** Prazo mais próximo, a partir da data escolhida, entre as metas que já começaram e estão abertas. */
  nextDue: { date: string; days: number } | null;
};

export function summarizeGroup(goals: GoalWithProgress[], date: string): GroupSummary {
  const total = goals.length;
  const done = goals.filter((g) => g.completed).length;
  const expired = goals.filter((g) => isExpired(g, date)).length;
  const ratio = total ? goals.reduce((s, g) => s + Math.min(g.progress / g.target, 1), 0) / total : 0;
  const due = goals
    .filter((g) => !g.completed && g.dueDate && g.dueDate >= date && !isBeforeStart(g, date))
    .map((g) => g.dueDate as string)
    .sort()[0];
  return {
    ratio,
    done,
    total,
    completed: total > 0 && done === total,
    expired,
    closed: total > 0 && done + expired === total,
    nextDue: due ? { date: due, days: daysBetween(date, due) } : null,
  };
}

/** Meta não concluída que não aceita mais registros na data escolhida. */
export function isExpired(goal: GoalWithProgress, date: string) {
  return !goal.completed && isLockedOn(goal, date);
}

/** Meta não concluída cuja janela de registro ainda não abriu na data escolhida. */
export function isUpcoming(goal: GoalWithProgress, date: string) {
  return !goal.completed && isBeforeStart(goal, date);
}

/** Abertos primeiro (na ordem original), concluídos no fim. */
export function openFirst<T>(items: T[], isDone: (item: T) => boolean): T[] {
  return [...items.filter((i) => !isDone(i)), ...items.filter(isDone)];
}
