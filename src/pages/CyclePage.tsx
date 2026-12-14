import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { CycleTree, Goal, GroupWithGoals } from "../../shared/schemas";
import { ConfirmDelete } from "../components/Field";
import { CycleForm } from "../components/forms/CycleForm";
import { GoalForm, modeLabels } from "../components/forms/GoalForm";
import { GroupForm } from "../components/forms/GroupForm";
import { errorMessage } from "../lib/api";
import { formatDate, formatNumber, formatPercent } from "../lib/format";
import {
  useCreateGoal,
  useCreateGroup,
  useCycleTree,
  useDeleteCycle,
  useDeleteGoal,
  useDeleteGroup,
  useSetCycleStatus,
  useUpdateCycle,
  useUpdateGoal,
  useUpdateGroup,
} from "../lib/queries";

export function CyclePage() {
  const { cycleId = "" } = useParams();
  const tree = useCycleTree(cycleId);

  if (tree.isPending) return <p>Carregando…</p>;
  if (tree.isError) return <p role="alert">{errorMessage(tree.error)}</p>;
  return <CycleEditor cycle={tree.data} />;
}

function CycleEditor({ cycle }: { cycle: CycleTree }) {
  const [editing, setEditing] = useState(false);
  const [addingGroup, setAddingGroup] = useState(false);
  const update = useUpdateCycle();
  const setStatus = useSetCycleStatus();
  const remove = useDeleteCycle();
  const createGroup = useCreateGroup();
  const navigate = useNavigate();
  const totalWeight = cycle.groups.reduce((s, g) => s + g.weight, 0);
  const actionError = setStatus.error ?? remove.error;

  return (
    <section>
      <p>
        <Link to="/metas">← Ciclos</Link>
      </p>

      {editing ? (
        <CycleForm
          initial={cycle}
          submitLabel="Salvar"
          onCancel={() => setEditing(false)}
          onSubmit={async (data) => {
            await update.mutateAsync({ id: cycle.id, ...data });
            setEditing(false);
          }}
        />
      ) : (
        <div className="page-head">
          <div>
            <h1>
              {cycle.name}{" "}
              <span className={`badge ${cycle.status}`}>{cycle.status === "active" ? "Ativo" : "Encerrado"}</span>
            </h1>
            <div className="muted">
              {formatDate(cycle.startDate)} – {formatDate(cycle.endDate)}
            </div>
          </div>
          <div className="actions">
            <button type="button" onClick={() => setEditing(true)}>
              Editar
            </button>
            <button
              type="button"
              onClick={() => setStatus.mutate({ id: cycle.id, action: cycle.status === "active" ? "close" : "reopen" })}
            >
              {cycle.status === "active" ? "Encerrar ciclo" : "Reabrir ciclo"}
            </button>
            <ConfirmDelete
              label="Excluir ciclo"
              onConfirm={() => remove.mutate(cycle.id, { onSuccess: () => navigate("/metas") })}
            />
          </div>
        </div>
      )}
      {actionError && (
        <p role="alert" className="form-error">
          {errorMessage(actionError)}
        </p>
      )}

      <div className="page-head">
        <h2>Grupos</h2>
        {!addingGroup && (
          <button type="button" className="primary" onClick={() => setAddingGroup(true)}>
            Adicionar grupo
          </button>
        )}
      </div>

      {cycle.groups.length === 0 && !addingGroup && (
        <p>Nenhum grupo. Grupos reúnem metas parecidas (ex.: Livros, Cursos) e têm um peso no progresso geral.</p>
      )}

      {addingGroup && (
        <GroupForm
          submitLabel="Criar grupo"
          onCancel={() => setAddingGroup(false)}
          onSubmit={async (data) => {
            await createGroup.mutateAsync({ cycleId: cycle.id, ...data });
            setAddingGroup(false);
          }}
        />
      )}

      {cycle.groups.map((g) => (
        <GroupCard key={g.id} group={g} share={totalWeight ? g.weight / totalWeight : 0} />
      ))}
    </section>
  );
}

function GroupCard({ group, share }: { group: GroupWithGoals; share: number }) {
  const [editing, setEditing] = useState(false);
  const [addingGoal, setAddingGoal] = useState(false);
  const update = useUpdateGroup();
  const remove = useDeleteGroup();
  const createGoal = useCreateGoal();

  return (
    <article className="card group" aria-label={`Grupo ${group.name}`}>
      {editing ? (
        <GroupForm
          initial={group}
          submitLabel="Salvar"
          onCancel={() => setEditing(false)}
          onSubmit={async (data) => {
            await update.mutateAsync({ id: group.id, ...data });
            setEditing(false);
          }}
        />
      ) : (
        <header className="group-head">
          <h3>
            {group.icon && <span aria-hidden>{group.icon} </span>}
            {group.name}
          </h3>
          <span className="muted">
            peso {group.weight} · {formatPercent(share)} do total
          </span>
          <div className="actions">
            <button type="button" onClick={() => setEditing(true)}>
              Editar
            </button>
            <ConfirmDelete onConfirm={() => remove.mutate(group.id)} />
          </div>
        </header>
      )}

      {group.goals.length > 0 && (
        <ul className="list">
          {group.goals.map((goal) => (
            <GoalRow key={goal.id} goal={goal} />
          ))}
        </ul>
      )}

      {addingGoal ? (
        <GoalForm
          submitLabel="Criar meta"
          onCancel={() => setAddingGoal(false)}
          onSubmit={async (data) => {
            await createGoal.mutateAsync({ groupId: group.id, ...data });
            setAddingGoal(false);
          }}
        />
      ) : (
        <button type="button" onClick={() => setAddingGoal(true)}>
          + Meta
        </button>
      )}
    </article>
  );
}

function GoalRow({ goal }: { goal: Goal }) {
  const [editing, setEditing] = useState(false);
  const update = useUpdateGoal();
  const remove = useDeleteGoal();

  if (editing) {
    return (
      <li>
        <GoalForm
          initial={goal}
          submitLabel="Salvar"
          onCancel={() => setEditing(false)}
          onSubmit={async (data) => {
            await update.mutateAsync({ id: goal.id, ...data });
            setEditing(false);
          }}
        />
      </li>
    );
  }
  return (
    <li className="goal-row">
      <div>
        <strong>{goal.name}</strong>
        <div className="muted">
          {formatNumber(goal.target)} {goal.unit} · {modeLabels[goal.mode]} · {formatNumber(goal.pointsPerUnit)} pts/
          {goal.unit}
          {goal.completionBonus > 0 && ` · bônus ${formatNumber(goal.completionBonus)}`}
          {goal.startDate && ` · início ${formatDate(goal.startDate)}`}
          {goal.dueDate && ` · prazo ${formatDate(goal.dueDate)}`}
          {goal.dueDate && goal.earlyBonus > 0 && ` (+${formatNumber(goal.earlyBonus)} se antes)`}
          {goal.dueDate && goal.lockAfterDue && " · bloqueia depois do prazo"}
        </div>
      </div>
      <div className="actions">
        <button type="button" onClick={() => setEditing(true)}>
          Editar
        </button>
        <ConfirmDelete onConfirm={() => remove.mutate(goal.id)} />
      </div>
    </li>
  );
}
