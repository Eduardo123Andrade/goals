import { authClient } from "../lib/auth-client";

export function HomePage() {
  const { data } = authClient.useSession();
  return (
    <section>
      <h1>Olá, {data?.user.name?.split(" ")[0]}!</h1>
      <p>O painel de metas chega nas próximas fases.</p>
    </section>
  );
}
