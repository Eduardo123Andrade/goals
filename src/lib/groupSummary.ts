import type { GoalWithProgress } from "../../shared/schemas";
import { daysBetween } from "./date";

export type GroupSummary = {
  /** Média do progresso das metas (cada uma limitada a 100%), como no Painel. */
  ratio: number;
  done: number;
  total: number;
  completed: boolean;
  /** Prazo mais próximo, a partir da data escolhida, entre as metas ainda abertas. */
  nextDue: { date: string; days: number } | null;
};

export function summarizeGroup(goals: GoalWithProgress[], date: string): GroupSummary {
  const total = goals.length;
  const done = goals.filter((g) => g.completed).length;
  const ratio = total ? goals.reduce((s, g) => s + Math.min(g.progress / g.target, 1), 0) / total : 0;
  const due = goals
    .filter((g) => !g.completed && g.dueDate && g.dueDate >= date)
    .map((g) => g.dueDate as string)
    .sort()[0];
  return {
    ratio,
    done,
    total,
    completed: total > 0 && done === total,
    nextDue: due ? { date: due, days: daysBetween(date, due) } : null,
  };
}

/** Abertos primeiro (na ordem original), concluídos no fim. */
export function openFirst<T>(items: T[], isDone: (item: T) => boolean): T[] {
  return [...items.filter((i) => !isDone(i)), ...items.filter(isDone)];
}
