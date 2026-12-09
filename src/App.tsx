import { useEffect, useState } from "react";
import { fetchHealth, type Health } from "./api";

type State = { status: "loading" } | { status: "ok"; health: Health } | { status: "error"; message: string };

export function App() {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    fetchHealth()
      .then((health) => setState({ status: "ok", health }))
      .catch((err: unknown) =>
        setState({ status: "error", message: err instanceof Error ? err.message : String(err) }),
      );
  }, []);

  return (
    <main className="container">
      <h1>🎯 Metas</h1>
      {state.status === "loading" && <p>Conectando à API…</p>}
      {state.status === "error" && <p role="alert">Falha ao falar com a API: {state.message}</p>}
      {state.status === "ok" && (
        <p>
          API ok ({state.health.environment}) · D1 respondeu às {state.health.db.now} UTC
        </p>
      )}
    </main>
  );
}
