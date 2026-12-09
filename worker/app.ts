import { Hono } from "hono";
import { health } from "./routes/health";

export type AppEnv = { Bindings: Env };

export function createApp() {
  const app = new Hono<AppEnv>().basePath("/api");

  app.route("/health", health);

  app.notFound((c) => c.json({ error: { code: "not_found", message: "Rota não encontrada" } }, 404));

  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: { code: "internal", message: "Erro interno" } }, 500);
  });

  return app;
}
