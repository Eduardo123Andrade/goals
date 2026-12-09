import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { CycleForm } from "../components/forms/CycleForm";
import { errorMessage } from "../lib/api";
import { formatDate } from "../lib/format";
import { useCreateCycle, useCycles } from "../lib/queries";

export function MetasPage() {
  const cycles = useCycles();
  const create = useCreateCycle();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);

  if (cycles.isPending) return <p>Carregando…</p>;
  if (cycles.isError) return <p role="alert">{errorMessage(cycles.error)}</p>;

  const list = cycles.data;
  const showForm = creating || list.length === 0;

  return (
    <section>
      <div className="page-head">
        <h1>Metas e ciclos</h1>
        {!showForm && (
          <button type="button" className="primary" onClick={() => setCreating(true)}>
            Novo ciclo
          </button>
        )}
      </div>

      {list.length === 0 && <p>Nenhum ciclo ainda. Crie o primeiro para começar a cadastrar suas metas.</p>}

      {showForm && (
        <CycleForm
          submitLabel="Criar ciclo"
          onCancel={list.length ? () => setCreating(false) : undefined}
          onSubmit={async (data) => {
            const cycle = await create.mutateAsync(data);
            setCreating(false);
            navigate(`/metas/${cycle.id}`);
          }}
        />
      )}

      <ul className="list">
        {list.map((c) => (
          <li key={c.id} className="card cycle-item">
            <div>
              <Link to={`/metas/${c.id}`} className="title">
                {c.name}
              </Link>
              <div className="muted">
                {formatDate(c.startDate)} – {formatDate(c.endDate)}
              </div>
            </div>
            <span className={`badge ${c.status}`}>{c.status === "active" ? "Ativo" : "Encerrado"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
