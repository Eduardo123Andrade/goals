import { useId, useState } from "react";
import { Link, Route, Routes, useParams, useSearchParams } from "react-router";
import type { Cycle, GroupWithGoals } from "../../shared/schemas";
import { DayLogs } from "../components/DayLogs";
import { GoalEntry } from "../components/GoalEntry";
import { ProgressBar } from "../components/ProgressBar";
import { errorMessage } from "../lib/api";
import { clampDate, todayLocal } from "../lib/date";
import { formatDate, formatPercent, formatShortDate } from "../lib/format";
import { isExpired, isUpcoming, openFirst, summarizeGroup } from "../lib/groupSummary";
import { useCycles, useCycleTree } from "../lib/queries";

/** Rotas de /registrar: visão geral (cards de grupo) e a tela de um grupo. */
export function RegistrarRoutes() {
  return (
    <Routes>
      <Route index element={<RegistrarPage />} />
      <Route path=":cycleId/:groupId" element={<RegistrarGroupPage />} />
    </Routes>
  );
}

/**
 * Data escolhida para registrar, guardada na URL (`?data=AAAA-MM-DD`) para não se perder
 * ao entrar num grupo e voltar. Sem data na URL, usa hoje limitado ao período.
 */
function useEntryDate(min: string, max: string) {
  const [params, setParams] = useSearchParams();
  const raw = params.get("data");
  const date = clampDate(raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : todayLocal(), min, max);
  const setDate = (value: string) => setParams({ data: value }, { replace: true });
  return [date, setDate] as const;
}

function DatePicker({
  date,
  min,
  max,
  onChange,
}: {
  date: string;
  min: string;
  max: string;
  onChange: (d: string) => void;
}) {
  return (
    <label className="date-picker">
      Data{" "}
      <input
        type="date"
        value={date}
        min={min}
        max={max}
        onChange={(e) => e.target.value && onChange(e.target.value)}
      />
    </label>
  );
}

export function RegistrarPage() {
  const cycles = useCycles();
  if (cycles.isPending) return <p>Carregando…</p>;
  if (cycles.isError) return <p role="alert">{errorMessage(cycles.error)}</p>;
  const active = cycles.data.filter((c) => c.status === "active");
  if (active.length === 0) {
    return (
      <section>
        <h1>Registrar</h1>
        <p>
          Nenhum ciclo ativo. <Link to="/metas">Crie ou reabra um ciclo</Link> para registrar seu progresso.
        </p>
      </section>
    );
  }
  return <Overview cycles={active} />;
}

/** Uma data para todos os ciclos ativos; cada ciclo mostra seus grupos como cards. */
function Overview({ cycles }: { cycles: Cycle[] }) {
  // Datas YYYY-MM-DD ordenam como texto: período que cobre todos os ciclos ativos.
  const min = cycles.map((c) => c.startDate).sort()[0] ?? "";
  const max =
    cycles
      .map((c) => c.endDate)
      .sort()
      .at(-1) ?? "";
  const [date, setDate] = useEntryDate(min, max);
  const multiple = cycles.length > 1;

  return (
    <section>
      <div className="page-head">
        <h1>Registrar</h1>
        <DatePicker date={date} min={min} max={max} onChange={setDate} />
      </div>
      {cycles.map((c) => (
        <CycleGroups key={c.id} cycleId={c.id} date={date} showTitle={multiple} />
      ))}
    </section>
  );
}

function CycleGroups({ cycleId, date, showTitle }: { cycleId: string; date: string; showTitle: boolean }) {
  const tree = useCycleTree(cycleId);
  const titleId = useId();
  if (tree.isPending) return <p>Carregando…</p>;
  if (tree.isError) return <p role="alert">{errorMessage(tree.error)}</p>;

  const cycle = tree.data;
  const groups = cycle.groups.filter((g) => g.goals.length > 0);
  const inRange = date >= cycle.startDate && date <= cycle.endDate;
  const ordered = openFirst(groups, (g) => summarizeGroup(g.goals, date).closed);

  return (
    <section className="cycle-section" aria-labelledby={showTitle ? titleId : undefined}>
      {showTitle && (
        <h2 id={titleId} className="cycle-title">
          {cycle.name}
        </h2>
      )}
      {groups.length === 0 && (
        <p>
          Este ciclo ainda não tem metas. <Link to={`/metas/${cycle.id}`}>Cadastre as metas</Link>.
        </p>
      )}
      {!inRange && groups.length > 0 && (
        <p className="muted">
          Fora do período deste ciclo ({formatDate(cycle.startDate)} – {formatDate(cycle.endDate)}).
        </p>
      )}
      {inRange && (
        <div className="group-grid">
          {ordered.map((g) => (
            <GroupCard key={g.id} cycleId={cycle.id} group={g} date={date} />
          ))}
        </div>
      )}
    </section>
  );
}

function GroupCard({ cycleId, group, date }: { cycleId: string; group: GroupWithGoals; date: string }) {
  const s = summarizeGroup(group.goals, date);
  const to = `/registrar/${cycleId}/${group.id}?data=${date}`;
  const title = (
    <strong>
      {group.icon && <span aria-hidden>{group.icon} </span>}
      {group.name}
    </strong>
  );

  if (s.closed) {
    const label = s.completed ? "concluído" : "prazo encerrado";
    return (
      <Link to={to} className="card group-card closed" aria-label={`${group.name} (${label})`}>
        {title}
        {s.completed ? (
          <span className="badge active">✓ Concluído</span>
        ) : (
          <span className="badge">Prazo encerrado</span>
        )}
      </Link>
    );
  }

  return (
    <Link to={to} className="card group-card" aria-label={group.name}>
      {title}
      <ProgressBar value={s.ratio} max={1} label={`Progresso de ${group.name}`} />
      <div className="muted">
        {formatPercent(s.ratio)} · {s.done} de {s.total} {s.total === 1 ? "meta concluída" : "metas concluídas"}
      </div>
      {s.nextDue && (
        <div className={s.nextDue.days <= 1 ? "deadline urgent" : "muted"}>
          Próximo prazo: {s.nextDue.days === 0 ? "hoje" : formatShortDate(s.nextDue.date)}
          {s.nextDue.days > 0 && ` (faltam ${s.nextDue.days} ${s.nextDue.days === 1 ? "dia" : "dias"})`}
        </div>
      )}
    </Link>
  );
}

/** Tela de um grupo: metas abertas para registrar, concluídas recolhidas no fim e registros do dia. */
export function RegistrarGroupPage() {
  const { cycleId = "", groupId = "" } = useParams();
  const tree = useCycleTree(cycleId);
  if (tree.isPending) return <p>Carregando…</p>;
  if (tree.isError) return <p role="alert">{errorMessage(tree.error)}</p>;
  const group = tree.data.groups.find((g) => g.id === groupId);
  if (!group) {
    return (
      <section>
        <p role="alert">Grupo não encontrado.</p>
        <Link to="/registrar">← Voltar</Link>
      </section>
    );
  }
  return <GroupEntries cycleName={tree.data.name} cycleId={cycleId} range={tree.data} group={group} />;
}

function GroupEntries({
  cycleName,
  cycleId,
  range,
  group,
}: {
  cycleName: string;
  cycleId: string;
  range: { startDate: string; endDate: string };
  group: GroupWithGoals;
}) {
  const [date, setDate] = useEntryDate(range.startDate, range.endDate);
  const [feedback, setFeedback] = useState<string | null>(null);
  const open = group.goals.filter((g) => !g.completed && !isExpired(g, date) && !isUpcoming(g, date));
  const upcoming = group.goals.filter((g) => isUpcoming(g, date));
  const done = group.goals.filter((g) => g.completed);
  const expired = group.goals.filter((g) => isExpired(g, date));

  return (
    <section>
      <Link to={`/registrar?data=${date}`} className="back-link">
        ← Voltar
      </Link>
      <div className="page-head">
        <div>
          <h1>
            {group.icon && <span aria-hidden>{group.icon} </span>}
            {group.name}
          </h1>
          <div className="muted">{cycleName}</div>
        </div>
        <DatePicker date={date} min={range.startDate} max={range.endDate} onChange={setDate} />
      </div>

      <p className="toast" aria-live="polite">
        {feedback}
      </p>

      {group.goals.length === 0 && <p>Este grupo ainda não tem metas.</p>}
      {open.length === 0 && done.length > 0 && expired.length === 0 && (
        <p className="muted">Todas as metas deste grupo foram concluídas. 🎉</p>
      )}
      {open.length === 0 && (expired.length > 0 || upcoming.length > 0) && (
        <p className="muted">Nenhuma meta aceita registros nesta data.</p>
      )}

      <div className="entry-grid">
        {open.map((goal) => (
          <GoalEntry key={goal.id} goal={goal} date={date} onFeedback={setFeedback} />
        ))}
      </div>

      {done.length > 0 && (
        <details className="done-goals">
          <summary>Concluídas ({done.length})</summary>
          <div className="entry-grid">
            {done.map((goal) => (
              <GoalEntry key={goal.id} goal={goal} date={date} onFeedback={setFeedback} />
            ))}
          </div>
        </details>
      )}

      {upcoming.length > 0 && (
        <details className="done-goals">
          <summary>Próximas ({upcoming.length})</summary>
          <div className="entry-grid">
            {upcoming.map((goal) => (
              <GoalEntry key={goal.id} goal={goal} date={date} onFeedback={setFeedback} />
            ))}
          </div>
        </details>
      )}

      {expired.length > 0 && (
        <details className="done-goals">
          <summary>Prazo encerrado ({expired.length})</summary>
          <div className="entry-grid">
            {expired.map((goal) => (
              <GoalEntry key={goal.id} goal={goal} date={date} onFeedback={setFeedback} />
            ))}
          </div>
        </details>
      )}

      <DayLogs cycleId={cycleId} goals={group.goals} date={date} onFeedback={setFeedback} />
    </section>
  );
}
