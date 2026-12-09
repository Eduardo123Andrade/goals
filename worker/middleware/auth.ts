import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../app";

/** Exige sessão válida; disponibiliza `c.var.user` para as rotas. */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const session = await c.var.auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) {
    return c.json({ error: { code: "unauthorized", message: "Faça login para continuar" } }, 401);
  }
  c.set("user", session.user);
  await next();
});
