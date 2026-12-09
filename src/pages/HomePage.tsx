import { Link } from "react-router";
import { authClient } from "../lib/auth-client";

export function HomePage() {
  const { data } = authClient.useSession();
  return (
    <section>
      <h1>Olá, {data?.user.name?.split(" ")[0]}!</h1>
      <p>
        O painel de progresso chega nas próximas fases. Por enquanto, cadastre seus{" "}
        <Link to="/metas">ciclos e metas</Link> e as <Link to="/loja">recompensas</Link>.
      </p>
    </section>
  );
}
