import { useState } from "react";
import type { Redemption, Reward } from "../../shared/schemas";
import { ConfirmAction, ConfirmDelete } from "../components/Field";
import { RewardForm } from "../components/forms/RewardForm";
import { ProgressBar } from "../components/ProgressBar";
import { errorMessage } from "../lib/api";
import { formatNumber } from "../lib/format";
import {
  useCreateReward,
  useDeleteReward,
  usePoints,
  useRedeem,
  useRedemptions,
  useRewards,
  useUndoRedemption,
  useUpdateReward,
} from "../lib/queries";

const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function LojaPage() {
  const rewards = useRewards();
  const points = usePoints();
  const create = useCreateReward();
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (rewards.isPending || points.isPending) return <p>Carregando…</p>;
  if (rewards.isError) return <p role="alert">{errorMessage(rewards.error)}</p>;
  if (points.isError) return <p role="alert">{errorMessage(points.error)}</p>;

  const balance = points.data.balance;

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

      <div className="card kpi balance">
        <div className="kpi-label">Seu saldo</div>
        <div className="kpi-value">⭐ {formatNumber(balance)} pontos</div>
        <div className="muted">
          ganhos {formatNumber(points.data.earned)} · gastos {formatNumber(points.data.spent)}
        </div>
      </div>

      <p className="toast" aria-live="polite">
        {message}
      </p>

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

      <ul className="list rewards">
        {rewards.data.map((r) => (
          <RewardRow key={r.id} reward={r} balance={balance} onRedeemed={setMessage} />
        ))}
      </ul>

      <History onUndone={setMessage} />
    </section>
  );
}

function RewardRow({
  reward,
  balance,
  onRedeemed,
}: {
  reward: Reward;
  balance: number;
  onRedeemed: (m: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const update = useUpdateReward();
  const remove = useDeleteReward();
  const redeem = useRedeem();
  const missing = reward.cost - balance;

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
    <li className={`card reward-row${reward.active ? "" : " inactive"}`} aria-label={reward.name}>
      <span className="reward-icon" aria-hidden>
        {reward.icon ?? "🎁"}
      </span>
      <div className="reward-info">
        <strong>{reward.name}</strong>
        <div className="muted">
          {formatNumber(reward.cost)} pontos
          {!reward.active && " · oculta"}
          {reward.active && missing > 0 && ` · faltam ${formatNumber(missing)}`}
        </div>
        {reward.active && missing > 0 && (
          <ProgressBar value={balance} max={reward.cost} label={`Saldo para ${reward.name}`} />
        )}
        {redeem.isError && (
          <p role="alert" className="form-error">
            {errorMessage(redeem.error)}
          </p>
        )}
      </div>
      <div className="actions">
        {reward.active && (
          <ConfirmAction
            label="Resgatar"
            confirmLabel={`Gastar ${formatNumber(reward.cost)} pontos`}
            tone="primary"
            disabled={missing > 0 || redeem.isPending}
            onConfirm={() =>
              redeem.mutate(reward.id, {
                onSuccess: () => onRedeemed(`🎉 ${reward.name} resgatada! Aproveite.`),
              })
            }
          />
        )}
        <details className="menu">
          <summary aria-label={`Gerenciar ${reward.name}`}>⋯</summary>
          <div className="menu-items">
            <button type="button" onClick={() => update.mutate({ id: reward.id, active: !reward.active })}>
              {reward.active ? "Ocultar" : "Mostrar"}
            </button>
            <button type="button" onClick={() => setEditing(true)}>
              Editar
            </button>
            <ConfirmDelete onConfirm={() => remove.mutate(reward.id)} />
          </div>
        </details>
      </div>
    </li>
  );
}

function History({ onUndone }: { onUndone: (m: string) => void }) {
  const history = useRedemptions();
  const undo = useUndoRedemption();

  if (!history.data?.length) return null;
  return (
    <div className="history">
      <h2>Resgates</h2>
      {undo.isError && (
        <p role="alert" className="form-error">
          {errorMessage(undo.error)}
        </p>
      )}
      <ul className="list">
        {history.data.map((h: Redemption) => (
          <li key={h.id} className="log-row">
            <span>
              <span aria-hidden>{h.icon ?? "🎁"} </span>
              {h.name}
            </span>
            <span className="muted">{dateTimeFmt.format(h.createdAt)}</span>
            <span className="points">−{formatNumber(h.cost)} pts</span>
            <ConfirmAction
              label="Desfazer"
              confirmLabel="Devolver os pontos"
              tone="primary"
              onConfirm={() => undo.mutate(h.id, { onSuccess: () => onUndone(`Resgate desfeito: ${h.name}.`) })}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
