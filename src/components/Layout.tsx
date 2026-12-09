import { Outlet, useNavigate } from "react-router";
import { authClient, signOut } from "../lib/auth-client";

export function Layout() {
  const { data } = authClient.useSession();
  const navigate = useNavigate();

  async function handleSignOut() {
    await signOut();
    navigate("/login", { replace: true });
  }

  return (
    <>
      <header className="topbar">
        <span className="brand">🎯 Metas</span>
        {data && (
          <div className="user">
            {data.user.image && <img src={data.user.image} alt="" className="avatar" referrerPolicy="no-referrer" />}
            <span>{data.user.name}</span>
            <button type="button" onClick={handleSignOut}>
              Sair
            </button>
          </div>
        )}
      </header>
      <main className="container">
        <Outlet />
      </main>
    </>
  );
}
