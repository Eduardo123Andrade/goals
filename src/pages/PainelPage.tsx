import { useState } from "react";
import { Link } from "react-router";
import type { DashboardGoal, DashboardResponse } from "../../shared/dashboard";
import { PointsChart } from "../components/charts/PointsChart";
import { ProgressChart } from "../components/charts/ProgressChart";
import { ProgressBar } from "../components/ProgressBar";
import { errorMessage } from "../lib/api";
import { todayLocal } from "../lib/date";
import { formatDate, formatDecimal, formatNumber, formatPercent, formatShortDate } from "../lib/format";
import { useCycles, useDashboard } from "../lib/queries";

export function PainelPage() {
  const cycles = useCycles();
  const [selected, setSelected] = useState<string | null>(null);

  if (cycles.isPending) return <p>Carregando…</p>;
  if (cycles.isError) return <p role="alert">{errorMessage(cycles.error)}</p>;
  if (cycles.data.length === 0) {
    return (
      <section>
        <h1>Painel</h1>
        <p>
          Você ainda não tem ciclos. <Link to="/metas">Crie um ciclo com suas metas</Link> e depois{" "}
          <Link to="/registrar">registre o progresso</Link> para ver o painel.
        </p>
      </section>
    );
  }

  const fallback = cycles.data.find((c) => c.status === "active") ?? cycles.data[0];
  const cycleId = selected ?? fallback?.id ?? "";

  return (
    <section>
      <div className="page-head">
        <h1>Painel</h1>
        {cycles.data.length > 1 && (
          <label className="date-picker">
            Ciclo{" "}
            <select value={cycleId} onChange={(e) => setSelected(e.target.value)}>
              {cycles.data.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.status === "closed" ? " (encerrado)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <Dashboard cycleId={cycleId} />
    </section>
  );
}

function Dashboard({ cycleId }: { cycleId: string }) {
  const today = todayLocal();
  const q = useDashboard(cycleId, today);

  if (q.isPending) return <p>Carregando…</p>;
  if (q.isError) return <p role="alert">{errorMessage(q.error)}</p>;
  const d = q.data;
  const goalCount = d.groups.reduce((s, g) => s + g.goals.length, 0);

  return (
    <div className="viz-root">
      <p className="muted">
        {d.cycle.name} · {formatDate(d.cycle.startDate)} – {formatDate(d.cycle.endDate)}
      </p>

      <div className="kpis">
        <Kpi label="Progresso geral" value={formatPercent(d.overall)} hero>
          <ProgressBar value={d.overall} max={1} label="Progresso geral" />
        </Kpi>
        <Kpi
          label="Tempo decorrido"
          value={formatPercent(d.time.ratio)}
          detail={`dia ${d.time.elapsed} de ${d.time.total}${d.time.left ? ` · ${d.time.left} restantes` : ""}`}
        />
        <Kpi label="Pontos no ciclo" value={formatNumber(d.cyclePoints)} />
        <Kpi label="Saldo para gastar" value={formatNumber(d.balance)} detail={<Link to="/loja">Ir à loja</Link>} />
      </div>

      {goalCount === 0 ? (
        <p>
          Este ciclo não tem metas ainda. <Link to={`/metas/${d.cycle.id}`}>Cadastre as metas</Link>.
        </p>
      ) : (
        <>
          <div className="charts">
            <figure className="card chart">
              <figcaption>Evolução do progresso geral</figcaption>
              <ProgressChart series={d.series} />
            </figure>
            <figure className="card chart">
              <figcaption>Pontos por dia</figcaption>
              <PointsChart series={d.series} />
            </figure>
          </div>
          <SeriesTable series={d.series} />

          <h2>Grupos e metas</h2>
          {d.groups
            .filter((g) => g.goals.length > 0)
            .map((g) => (
              <article key={g.id} className="card meter-group" aria-label={`Grupo ${g.name}`}>
                <header className="meter-row head">
                  <span className="meter-name">
                    {g.icon && <span aria-hidden>{g.icon} </span>}
                    {g.name} <span className="muted">· peso {g.weight}</span>
                  </span>
                  <ProgressBar value={g.ratio} max={1} label={`Progresso de ${g.name}`} />
                  <span className="meter-value">{formatPercent(g.ratio)}</span>
                </header>
                <ul className="list">
                  {g.goals.map((goal) => (
                    <GoalMeter key={goal.id} goal={goal} />
                  ))}
                </ul>
              </article>
            ))}
        </>
      )}
    </div>
  );
}

function Kpi({
  label,
  value,
  detail,
  hero,
  children,
}: {
  label: string;
  value: string;
  detail?: React.ReactNode;
  hero?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className={`card kpi${hero ? " hero" : ""}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {children}
      {detail && <div className="muted">{detail}</div>}
    </div>
  );
}

const statusInfo: Record<DashboardGoal["status"], { icon: string; label: string }> = {
  done: { icon: "✓", label: "Concluída" },
  ahead: { icon: "▲", label: "No ritmo" },
  behind: { icon: "▼", label: "Atrasada" },
};

function GoalMeter({ goal }: { goal: DashboardGoal }) {
  const status = statusInfo[goal.status];
  return (
    <li className="meter-row">
      <span className="meter-name">
        {goal.name}
        <span className="muted">
          {" "}
          · {formatNumber(goal.progress)}/{formatNumber(goal.target)} {goal.unit}
        </span>
      </span>
      <ProgressBar value={goal.ratio} max={1} label={`Progresso de ${goal.name}`} />
      <span className="meter-value">{formatPercent(goal.ratio)}</span>
      <span className={`status ${goal.status}`}>
        <span aria-hidden className="status-icon">
          {status.icon}
        </span>{" "}
        {status.label}
        {goal.perDay !== null && (
          <span className="muted">
            {" "}
            · {formatDecimal(goal.perDay)} {goal.unit}/dia
          </span>
        )}
      </span>
    </li>
  );
}

function SeriesTable({ series }: { series: DashboardResponse["series"] }) {
  return (
    <details className="table-view">
      <summary>Ver dados em tabela</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">Dia</th>
            <th scope="col">Progresso geral</th>
            <th scope="col">Ritmo ideal</th>
            <th scope="col">Pontos</th>
          </tr>
        </thead>
        <tbody>
          {series.map((s) => (
            <tr key={s.date}>
              <td>{formatShortDate(s.date)}</td>
              <td>{formatPercent(s.overall)}</td>
              <td>{formatPercent(s.ideal)}</td>
              <td>{formatNumber(s.points)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
