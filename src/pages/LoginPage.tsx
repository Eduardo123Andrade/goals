import { useState } from "react";
import { Navigate } from "react-router";
import { authClient, signInWithGoogle } from "../lib/auth-client";

export function LoginPage() {
  const { data, isPending } = authClient.useSession();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!isPending && data) return <Navigate to="/" replace />;

  async function handleClick() {
    setLoading(true);
    setError(null);
    const res = await signInWithGoogle();
    if (res?.error) {
      setError(res.error.message ?? "Não foi possível entrar");
      setLoading(false);
    }
  }

  return (
    <main className="login">
      <h1>🎯 Metas</h1>
      <p>Acompanhe suas metas e troque pontos por recompensas.</p>
      <button type="button" className="google-btn" onClick={handleClick} disabled={loading}>
        {loading ? "Redirecionando…" : "Entrar com Google"}
      </button>
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
