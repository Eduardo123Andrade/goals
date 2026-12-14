// Janela de registro de uma meta, usada pela API (recusa o registro) e pelo front (esconde os botões).
// Vale a data do registro, não a de hoje: um treino feito no último dia pode ser registrado depois.

type Window = { startDate: string | null; dueDate: string | null; lockAfterDue: boolean };

/** A meta ainda não começou na data `date` (YYYY-MM-DD). O próprio dia do início já vale. */
export function isBeforeStart(goal: Window, date: string) {
  return goal.startDate !== null && date < goal.startDate;
}

/**
 * A meta não aceita registros na data `date`: o bloqueio está ligado e a data é posterior ao
 * prazo. O próprio dia do prazo ainda vale.
 */
export function isLockedOn(goal: Window, date: string) {
  return goal.lockAfterDue && goal.dueDate !== null && date > goal.dueDate;
}

/** Erro de campo quando o início vem depois do prazo; `null` se estiver tudo certo. */
export function windowError(goal: Pick<Window, "startDate" | "dueDate">) {
  if (goal.startDate && goal.dueDate && goal.startDate > goal.dueDate) {
    return "O início deve ser igual ou anterior ao prazo";
  }
  return null;
}
