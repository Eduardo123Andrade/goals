import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import { isBeforeStart, isLockedOn } from "../../shared/deadline";
import type { Cycle, DayPlan } from "../../shared/schemas";
import { DatePicker, useEntryDate } from "../components/DatePicker";
import { itemsDone } from "../components/DayPlanBanner";
import { ProgressBar } from "../components/ProgressBar";
import { errorMessage } from "../lib/api";
import { formatNumber } from "../lib/format";
import {
  useCycles,
  useCycleTree,
  useDayPlan,
  useDeletePlan,
  useSavePlan,
  useSettings,
  useUpdateSettings,
} from "../lib/queries";

/** Metas escolhidas para o dia: id da meta → quantidade (texto do input). */
type Selection = Record<string, string>;

export function PlanejarPage() {
  const cycles = useCycles();
  if (cycles.isPending) return <p>Carregando…</p>;
  if (cycles.isError) return <p role="alert">{errorMessage(cycles.error)}</p>;
  const active = cycles.data.filter((c) => c.status === "active");
  if (active.length === 0) {
    return (
      <section>
        <h1>Planejar o dia</h1>
        <p>
          Nenhum ciclo ativo. <Link to="/metas">Crie ou reabra um ciclo</Link> para planejar.
        </p>
      </section>
    );
  }
  return <Planner cycles={active} />;
}

function Planner({ cycles }: { cycles: Cycle[] }) {
  const min = cycles.map((c) => c.startDate).sort()[0] ?? "";
  const max =
    cycles
      .map((c) => c.endDate)
      .sort()
      .at(-1) ?? "";
  const [date, setDate] = useEntryDate(min, max);
  return (
    <section>
      <div className="page-head">
        <h1>Planejar o dia</h1>
        <DatePicker date={date} min={min} max={max} onChange={setDate} />
      </div>
      <p className="muted">
        Escolha as metas e quanto fazer em cada uma. Cumprindo tudo no dia, você ganha um bônus. O plano pode mudar até
        o primeiro registro do dia; depois disso, fica valendo.
      </p>
      <BonusSetting />
      <DayPlanSection key={date} date={date} cycles={cycles} />
    </section>
  );
}

function BonusSetting() {
  const settings = useSettings();
  const update = useUpdateSettings();
  const [value, setValue] = useState<string | null>(null);
  if (!settings.isSuccess) return null;
  const current = value ?? String(settings.data.dailyPlanBonus);

  function submit(e: FormEvent) {
    e.preventDefault();
    const n = Number(current);
    if (current.trim() === "" || !Number.isInteger(n) || n < 0) return;
    update.mutate({ dailyPlanBonus: n }, { onSuccess: () => setValue(null) });
  }

  return (
    <form className="bonus-setting" onSubmit={submit} noValidate>
      <label>
        Bônus por dia cumprido{" "}
        <input
          type="number"
          min={0}
          value={current}
          onChange={(e) => setValue(e.target.value)}
          aria-describedby="bonus-hint"
        />
      </label>
      <button type="submit" disabled={update.isPending || value === null}>
        Salvar
      </button>
      <small id="bonus-hint" className="muted">
        Vale para os planos salvos a partir de agora.
      </small>
      {update.isError && (
        <p role="alert" className="form-error">
          {errorMessage(update.error)}
        </p>
      )}
    </form>
  );
}

function DayPlanSection({ date, cycles }: { date: string; cycles: Cycle[] }) {
  const plan = useDayPlan(date);
  if (plan.isPending) return <p>Carregando…</p>;
  if (plan.isError) return <p role="alert">{errorMessage(plan.error)}</p>;
  if (plan.data?.locked) return <PlanProgress plan={plan.data} />;
  return <PlanEditor date={date} cycles={cycles} plan={plan.data} />;
}

/** Plano travado (o dia já começou): só acompanha. */
function PlanProgress({ plan }: { plan: DayPlan }) {
  return (
    <div className="card plan">
      <header>
        {plan.complete ? (
          <strong>✅ Plano cumprido!{plan.awarded > 0 && ` +${formatNumber(plan.awarded)} pontos`}</strong>
        ) : (
          <strong>
            {itemsDone(plan)} de {plan.items.length} {plan.items.length === 1 ? "item" : "itens"}
            {plan.bonus > 0 && ` · +${formatNumber(plan.bonus)} ao cumprir tudo`}
          </strong>
        )}
        <span className="badge">Travado</span>
      </header>
      <p className="muted">O plano travou no primeiro registro do dia.</p>
      <ul className="plan-items">
        {plan.items.map((i) => (
          <li key={i.goalId} className={i.done >= i.amount ? "done" : undefined}>
            <div>
              {i.done >= i.amount ? "✓ " : ""}
              <strong>{i.goalName}</strong> <span className="muted">· {i.groupName}</span>
            </div>
            <ProgressBar value={Math.min(i.done, i.amount)} max={i.amount} label={`Plano de ${i.goalName}`} />
            <div className="muted">
              {formatNumber(i.done)} / {formatNumber(i.amount)} {i.unit}
            </div>
          </li>
        ))}
      </ul>
      <Link to={`/registrar?data=${plan.date}`}>Ir para Registrar →</Link>
    </div>
  );
}

function PlanEditor({ date, cycles, plan }: { date: string; cycles: Cycle[]; plan: DayPlan | null }) {
  const [selection, setSelection] = useState<Selection>(() =>
    Object.fromEntries((plan?.items ?? []).map((i) => [i.goalId, String(i.amount)])),
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const save = useSavePlan(date);
  const remove = useDeletePlan(date);
  const chosen = Object.entries(selection);

  const toggle = (goalId: string, on: boolean) =>
    setSelection((s) => {
      const next = { ...s };
      if (on) next[goalId] = "1";
      else delete next[goalId];
      return next;
    });
  const setAmount = (goalId: string, value: string) => setSelection((s) => ({ ...s, [goalId]: value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    const items = chosen.map(([goalId, raw]) => ({ goalId, amount: Number(raw) }));
    if (items.length === 0) return setLocalError("Escolha ao menos uma meta");
    if (items.some((i) => !Number.isInteger(i.amount) || i.amount < 1)) {
      return setLocalError("As quantidades devem ser números inteiros a partir de 1");
    }
    save.mutate({ items });
  }

  const saved = save.data ?? plan;

  return (
    <form className="plan-editor" onSubmit={submit} noValidate aria-label="Plano do dia">
      {cycles.map((c) => (
        <CycleChoices
          key={c.id}
          cycleId={c.id}
          date={date}
          showTitle={cycles.length > 1}
          selection={selection}
          onToggle={toggle}
          onAmount={setAmount}
        />
      ))}
      <div className="plan-actions">
        <button type="submit" className="primary" disabled={save.isPending}>
          {saved ? "Atualizar plano" : "Salvar plano"}
        </button>
        {saved && (
          <button type="button" disabled={remove.isPending} onClick={() => remove.mutate()}>
            Apagar plano
          </button>
        )}
        <span className="muted">
          {chosen.length} {chosen.length === 1 ? "meta escolhida" : "metas escolhidas"}
        </span>
      </div>
      {saved && !save.isPending && (
        <p className="muted" aria-live="polite">
          Plano salvo com {saved.items.length} {saved.items.length === 1 ? "meta" : "metas"}
          {saved.bonus > 0 && ` · +${formatNumber(saved.bonus)} ao cumprir tudo`}.
        </p>
      )}
      {(localError || save.isError || remove.isError) && (
        <p role="alert" className="form-error">
          {localError ?? errorMessage(save.error ?? remove.error)}
        </p>
      )}
    </form>
  );
}

function CycleChoices({
  cycleId,
  date,
  showTitle,
  selection,
  onToggle,
  onAmount,
}: {
  cycleId: string;
  date: string;
  showTitle: boolean;
  selection: Selection;
  onToggle: (goalId: string, on: boolean) => void;
  onAmount: (goalId: string, value: string) => void;
}) {
  const tree = useCycleTree(cycleId);
  if (tree.isPending) return <p>Carregando…</p>;
  if (tree.isError) return <p role="alert">{errorMessage(tree.error)}</p>;
  const cycle = tree.data;
  if (date < cycle.startDate || date > cycle.endDate) return null;
  // Só metas que aceitam registro nessa data.
  const groups = cycle.groups
    .map((g) => ({
      ...g,
      goals: g.goals.filter((goal) => !goal.completed && !isBeforeStart(goal, date) && !isLockedOn(goal, date)),
    }))
    .filter((g) => g.goals.length > 0);
  if (groups.length === 0) return null;

  return (
    <div className="cycle-section">
      {showTitle && <h2 className="cycle-title">{cycle.name}</h2>}
      {groups.map((g) => (
        <fieldset key={g.id} className="card plan-group">
          <legend>
            {g.icon && <span aria-hidden>{g.icon} </span>}
            {g.name}
          </legend>
          {g.goals.map((goal) => {
            const picked = goal.id in selection;
            const left = goal.target - goal.progress;
            return (
              <div key={goal.id} className={`plan-choice${picked ? " picked" : ""}`}>
                <label>
                  <input type="checkbox" checked={picked} onChange={(e) => onToggle(goal.id, e.target.checked)} />{" "}
                  {goal.name}{" "}
                  <span className="muted">
                    · faltam {formatNumber(left)} {goal.unit}
                  </span>
                </label>
                {picked && (
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={goal.mode === "position" ? left : undefined}
                    aria-label={`${goal.name}: quantidade no dia`}
                    value={selection[goal.id]}
                    onChange={(e) => onAmount(goal.id, e.target.value)}
                  />
                )}
              </div>
            );
          })}
        </fieldset>
      ))}
    </div>
  );
}
