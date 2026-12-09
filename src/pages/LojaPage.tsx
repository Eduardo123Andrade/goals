import { useState } from "react";
import type { Reward } from "../../shared/schemas";
import { ConfirmDelete } from "../components/Field";
import { RewardForm } from "../components/forms/RewardForm";
import { errorMessage } from "../lib/api";
import { formatNumber } from "../lib/format";
import { useCreateReward, useDeleteReward, useRewards, useUpdateReward } from "../lib/queries";

export function LojaPage() {
  const rewards = useRewards();
  const create = useCreateReward();
  const [adding, setAdding] = useState(false);

  if (rewards.isPending) return <p>Carregando…</p>;
  if (rewards.isError) return <p role="alert">{errorMessage(rewards.error)}</p>;

  return (
    <section>
      <div className="page-head">
        <h1>Loja de recompensas</h1>
        {!adding && (
          <button type="button" className="primary" onClick={() => setAdding(true)}>
            Nova recompensa
          </button>
        )}
      </div>

      {rewards.data.length === 0 && !adding && (
        <p>Cadastre recompensas que você quer conquistar com seus pontos (ex.: comer fora, um livro novo).</p>
      )}

      {adding && (
        <RewardForm
          submitLabel="Criar recompensa"
          onCancel={() => setAdding(false)}
          onSubmit={async (data) => {
            await create.mutateAsync(data);
            setAdding(false);
          }}
        />
      )}

      <ul className="list">
        {rewards.data.map((r) => (
          <RewardRow key={r.id} reward={r} />
        ))}
      </ul>
    </section>
  );
}

function RewardRow({ reward }: { reward: Reward }) {
  const [editing, setEditing] = useState(false);
  const update = useUpdateReward();
  const remove = useDeleteReward();

  if (editing) {
    return (
      <li>
        <RewardForm
          initial={reward}
          submitLabel="Salvar"
          onCancel={() => setEditing(false)}
          onSubmit={async (data) => {
            await update.mutateAsync({ id: reward.id, ...data });
            setEditing(false);
          }}
        />
      </li>
    );
  }
  return (
    <li className={`card reward-row${reward.active ? "" : " inactive"}`}>
      <span className="reward-icon" aria-hidden>
        {reward.icon ?? "🎁"}
      </span>
      <div>
        <strong>{reward.name}</strong>
        <div className="muted">
          {formatNumber(reward.cost)} pontos{reward.active ? "" : " · oculta"}
        </div>
      </div>
      <div className="actions">
        <button type="button" onClick={() => update.mutate({ id: reward.id, active: !reward.active })}>
          {reward.active ? "Ocultar" : "Mostrar"}
        </button>
        <button type="button" onClick={() => setEditing(true)}>
          Editar
        </button>
        <ConfirmDelete onConfirm={() => remove.mutate(reward.id)} />
      </div>
    </li>
  );
}
