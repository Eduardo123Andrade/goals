import type { GoalWithProgress, LogEntry } from "../../shared/schemas";
import { errorMessage } from "../lib/api";
import { formatDate, formatNumber } from "../lib/format";
import { useLogs, useUndoLog } from "../lib/queries";

/** Registros do dia das metas informadas (ex.: as de um grupo), com desfazer. */
export function DayLogs({
  cycleId,
  goals,
  date,
  onFeedback,
}: {
  cycleId: string;
  goals: GoalWithProgress[];
  date: string;
  onFeedback: (m: string) => void;
}) {
  const logs = useLogs(cycleId, date);
  const undo = useUndoLog();
  const goalsById = new Map(goals.map((goal) => [goal.id, goal]));
  const rows = logs.data?.filter((log) => goalsById.has(log.goalId));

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
      {rows?.length === 0 && <p className="muted">Nada registrado neste dia.</p>}
      <ul className="list">
        {rows?.map((log) => (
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
