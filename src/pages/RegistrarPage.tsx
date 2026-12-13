import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import type { CycleTree, GoalWithProgress, LogEntry } from "../../shared/schemas";
import { ProgressBar } from "../components/ProgressBar";
import { errorMessage } from "../lib/api";
import { clampDate, daysBetween, todayLocal } from "../lib/date";
import { formatDate, formatNumber, formatShortDate } from "../lib/format";
import { useActiveCycle, useCreateLog, useCycleTree, useLogs, useUndoLog } from "../lib/queries";

export function RegistrarPage() {
  const active = useActiveCycle();
  if (active.isPending) return <p>Carregando…</p>;
  if (active.isError) return <p role="alert">{errorMessage(active.error)}</p>;
  if (!active.data) {
    return (
      <section>
        <h1>Registrar</h1>
        <p>
          Nenhum ciclo ativo. <Link to="/metas">Crie ou reabra um ciclo</Link> para registrar seu progresso.
        </p>
      </section>
    );
  }
  return <Registrar cycleId={active.data.id} />;
}

function Registrar({ cycleId }: { cycleId: string }) {
  const tree = useCycleTree(cycleId);
  const [date, setDate] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (tree.isPending) return <p>Carregando…</p>;
  if (tree.isError) return <p role="alert">{errorMessage(tree.error)}</p>;

  const cycle = tree.data;
  const selected = date ?? clampDate(todayLocal(), cycle.startDate, cycle.endDate);
  const goals = cycle.groups.flatMap((g) => g.goals);

  return (
    <section>
      <div className="page-head">
        <h1>Registrar</h1>
        <label className="date-picker">
          Data{" "}
          <input
            type="date"
            value={selected}
            min={cycle.startDate}
            max={cycle.endDate}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </label>
      </div>

      <p className="toast" aria-live="polite">
        {feedback}
      </p>

      {goals.length === 0 && (
        <p>
          Este ciclo ainda não tem metas. <Link to={`/metas/${cycle.id}`}>Cadastre as metas</Link>.
        </p>
      )}

      {cycle.groups
        .filter((g) => g.goals.length > 0)
        .map((g) => (
          <div key={g.id} className="entry-group">
            <h2>
              {g.icon && <span aria-hidden>{g.icon} </span>}
              {g.name}
            </h2>
            <div className="entry-grid">
              {g.goals.map((goal) => (
                <GoalEntry key={goal.id} goal={goal} date={selected} onFeedback={setFeedback} />
              ))}
            </div>
          </div>
        ))}

      <DayLogs cycle={cycle} date={selected} onFeedback={setFeedback} />
    </section>
  );
}

function GoalEntry({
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

  async function submit(input: { amount?: number; position?: number }) {
    try {
      const res = await create.mutateAsync({ goalId: goal.id, date, ...input });
      setValue("");
      const bonus = res.bonus ? ` 🎉 Meta concluída! +${formatNumber(res.bonus.points)} de bônus` : "";
      const early = res.earlyBonus ? ` ⏱️ Antes do prazo: +${formatNumber(res.earlyBonus.points)}` : "";
      onFeedback(`${goal.name}: +${formatNumber(res.log.points)} pontos.${bonus}${early}`);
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
    <article className={`card entry${goal.completed ? " done" : ""}`} aria-label={goal.name}>
      <header>
        <strong>{goal.name}</strong>
        {goal.completed && <span className="badge active">Concluída</span>}
      </header>
      <ProgressBar value={goal.progress} max={goal.target} label={`Progresso de ${goal.name}`} />
      <div className="muted">
        {formatNumber(goal.progress)} / {formatNumber(goal.target)} {goal.unit}
      </div>
      <Deadline goal={goal} date={date} />

      {isPosition && goal.completed ? null : (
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
  if (!goal.dueDate || goal.completed) return null;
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

function DayLogs({ cycle, date, onFeedback }: { cycle: CycleTree; date: string; onFeedback: (m: string) => void }) {
  const logs = useLogs(cycle.id, date);
  const undo = useUndoLog();
  const goalsById = new Map(cycle.groups.flatMap((g) => g.goals).map((goal) => [goal.id, goal]));

  function describe(log: LogEntry) {
    const goal = goalsById.get(log.goalId);
    if (log.kind === "bonus") return `${goal?.name ?? "Meta"}: bônus de conclusão`;
    if (log.kind === "early_bonus") return `${goal?.name ?? "Meta"}: bônus antes do prazo`;
    if (log.position !== null) return `${goal?.name}: até ${log.position} ${goal?.unit} (+${log.amount})`;
    return `${goal?.name}: +${log.amount} ${goal?.unit}`;
  }

  async function handleUndo(log: LogEntry) {
    try {
      const res = await undo.mutateAsync(log.id);
      onFeedback(`Registro desfeito${res.revokedBonus ? " (bônus estornado)" : ""}.`);
    } catch {
      // exibido abaixo
    }
  }

  return (
    <div className="day-logs">
      <h2>Registros de {formatDate(date)}</h2>
      {undo.isError && (
        <p role="alert" className="form-error">
          {errorMessage(undo.error)}
        </p>
      )}
      {logs.isPending && <p>Carregando…</p>}
      {logs.data?.length === 0 && <p className="muted">Nada registrado neste dia.</p>}
      <ul className="list">
        {logs.data?.map((log) => (
          <li key={log.id} className="log-row">
            <span>{describe(log)}</span>
            <span className="points">+{formatNumber(log.points)} pts</span>
            {log.kind === "progress" && (
              <button type="button" disabled={undo.isPending} onClick={() => handleUndo(log)}>
                Desfazer
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
