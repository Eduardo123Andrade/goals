import { type FormEvent, useState } from "react";
import { isBeforeStart, isLockedOn } from "../../shared/deadline";
import type { GoalWithProgress } from "../../shared/schemas";
import { errorMessage } from "../lib/api";
import { daysBetween } from "../lib/date";
import { formatNumber, formatShortDate } from "../lib/format";
import { useCreateLog } from "../lib/queries";
import { ProgressBar } from "./ProgressBar";

/** Cartão de uma meta com os botões de registro para a data escolhida. */
export function GoalEntry({
  goal,
  date,
  onFeedback,
}: {
  goal: GoalWithProgress;
  date: string;
  onFeedback: (msg: string) => void;
}) {
  const create = useCreateLog();
  const [value, setValue] = useState("");
  const isPosition = goal.mode === "position";
  const locked = isLockedOn(goal, date);
  const notStarted = isBeforeStart(goal, date);

  async function submit(input: { amount?: number; position?: number }) {
    try {
      const res = await create.mutateAsync({ goalId: goal.id, date, ...input });
      setValue("");
      const bonus = res.bonus ? ` 🎉 Meta concluída! +${formatNumber(res.bonus.points)} de bônus` : "";
      const early = res.earlyBonus ? ` ⏱️ Antes do prazo: +${formatNumber(res.earlyBonus.points)}` : "";
      const day = res.dayBonus ? ` ✅ Plano do dia cumprido! +${formatNumber(res.dayBonus)}` : "";
      onFeedback(`${goal.name}: +${formatNumber(res.log.points)} pontos.${bonus}${early}${day}`);
    } catch {
      // erro exibido abaixo via create.error
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const n = Number(value);
    if (value.trim() === "" || !Number.isFinite(n)) return;
    submit(isPosition ? { position: n } : { amount: n });
  }

  const busy = create.isPending;

  return (
    <article
      className={`card entry${goal.completed ? " done" : ""}${locked || notStarted ? " locked" : ""}`}
      aria-label={goal.name}
    >
      <header>
        <strong>{goal.name}</strong>
        {goal.completed && <span className="badge active">Concluída</span>}
        {locked && !goal.completed && <span className="badge">Prazo encerrado</span>}
        {notStarted && <span className="badge">Ainda não começou</span>}
      </header>
      <ProgressBar value={goal.progress} max={goal.target} label={`Progresso de ${goal.name}`} />
      <div className="muted">
        {formatNumber(goal.progress)} / {formatNumber(goal.target)} {goal.unit}
      </div>
      <Deadline goal={goal} date={date} />

      {notStarted ? (
        <div className="muted">Registros a partir de {formatShortDate(goal.startDate as string)}.</div>
      ) : locked ? (
        <div className="muted">
          Registros bloqueados: o prazo terminou em {formatShortDate(goal.dueDate as string)}.
        </div>
      ) : isPosition && goal.completed ? null : (
        <form className="entry-form" onSubmit={handleSubmit} noValidate>
          {!isPosition && (
            <>
              <button type="button" disabled={busy} onClick={() => submit({ amount: 1 })}>
                +1
              </button>
              <button type="button" disabled={busy} onClick={() => submit({ amount: 5 })}>
                +5
              </button>
            </>
          )}
          <input
            type="number"
            inputMode="numeric"
            aria-label={isPosition ? `${goal.name}: onde você parou` : `${goal.name}: quantidade`}
            placeholder={isPosition ? `${goal.unit} atual` : "qtd."}
            min={isPosition ? goal.progress + 1 : 1}
            max={isPosition ? goal.target : undefined}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <button type="submit" className="primary" disabled={busy || value.trim() === ""}>
            Registrar
          </button>
        </form>
      )}
      {create.isError && (
        <p role="alert" className="form-error">
          {errorMessage(create.error)}
        </p>
      )}
    </article>
  );
}

/**
 * Prazo da meta em relação à data escolhida para registrar (é a data do registro que
 * decide o bônus antecipado). Some quando a meta está concluída ou o prazo já passou.
 */
function Deadline({ goal, date }: { goal: GoalWithProgress; date: string }) {
  if (!goal.dueDate || goal.completed || isBeforeStart(goal, date)) return null;
  const days = daysBetween(date, goal.dueDate);
  if (days < 0) return null;
  const bonus = goal.earlyBonus > 0 ? goal.earlyBonus : null;
  let text: string;
  let urgent = false;
  if (days === 0) {
    text = "Prazo hoje";
  } else if (days === 1) {
    text = bonus ? `Prazo amanhã · último dia para o bônus antecipado (+${formatNumber(bonus)})` : "Prazo amanhã";
    urgent = bonus !== null;
  } else {
    text = `Prazo ${formatShortDate(goal.dueDate)} · faltam ${days} dias`;
    if (bonus) text += ` · +${formatNumber(bonus)} se concluir antes`;
  }
  return <div className={`deadline${urgent ? " urgent" : " muted"}`}>{text}</div>;
}
