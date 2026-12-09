/**
 * Regras de pontuação — funções puras, sem banco.
 *
 * - Meta de contagem: o registro soma `amount` unidades.
 * - Meta de posição: o registro informa a posição atual; a quantidade é a diferença para a anterior.
 * - Pontos = quantidade × pontos por unidade, gravados no momento do registro.
 * - Bônus de conclusão: creditado uma única vez, quando o progresso atinge o alvo;
 *   estornado se um "desfazer" deixar a meta abaixo do alvo.
 */

export type ScoringGoal = {
  mode: "count" | "position";
  target: number;
  pointsPerUnit: number;
  completionBonus: number;
};

export type GoalState = { progress: number; hasBonus: boolean };

export type EntryInput = { amount?: number; position?: number };

export type EntryPlan = {
  amount: number;
  position: number | null;
  points: number;
  bonus: number | null;
  progressAfter: number;
};

export class ScoringError extends Error {}

export function planEntry(goal: ScoringGoal, state: GoalState, input: EntryInput): EntryPlan {
  let amount: number;
  let position: number | null = null;

  if (goal.mode === "count") {
    if (input.amount === undefined || input.position !== undefined) {
      throw new ScoringError("Informe a quantidade (meta de contagem)");
    }
    if (!Number.isInteger(input.amount) || input.amount <= 0) {
      throw new ScoringError("A quantidade deve ser um inteiro positivo");
    }
    amount = input.amount;
  } else {
    if (input.position === undefined || input.amount !== undefined) {
      throw new ScoringError("Informe a posição atual (meta de posição)");
    }
    if (!Number.isInteger(input.position)) throw new ScoringError("A posição deve ser um número inteiro");
    if (input.position > goal.target) throw new ScoringError(`A posição não pode passar de ${goal.target}`);
    if (input.position <= state.progress) {
      throw new ScoringError(`A posição deve ser maior que a atual (${state.progress})`);
    }
    position = input.position;
    amount = input.position - state.progress;
  }

  const progressAfter = state.progress + amount;
  const reachedTarget = state.progress < goal.target && progressAfter >= goal.target;
  const bonus = reachedTarget && !state.hasBonus && goal.completionBonus > 0 ? goal.completionBonus : null;

  return { amount, position, points: amount * goal.pointsPerUnit, bonus, progressAfter };
}

export function planUndo(
  goal: ScoringGoal,
  state: GoalState,
  entry: { amount: number; isLatest: boolean },
): { revokeBonus: boolean; progressAfter: number } {
  if (goal.mode === "position" && !entry.isLatest) {
    throw new ScoringError("Em metas de posição, só o registro mais recente pode ser desfeito");
  }
  const progressAfter = state.progress - entry.amount;
  return { revokeBonus: state.hasBonus && progressAfter < goal.target, progressAfter };
}
