import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { authClient } from "../lib/auth-client";

export function RequireAuth({ children }: { children: ReactNode }) {
  const { data, isPending } = authClient.useSession();
  const location = useLocation();

  if (isPending) return <p className="container">Carregando…</p>;
  if (!data) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}
