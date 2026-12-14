import { Hono } from "hono";
import { type Auth, createAuth, type SessionUser } from "./auth";
import { HttpError } from "./lib/http";
import { backupRoute } from "./routes/backup";
import { cyclesRoute } from "./routes/cycles";
import { dashboardRoute } from "./routes/dashboard";
import { goalsRoute } from "./routes/goals";
import { groupsRoute } from "./routes/groups";
import { health } from "./routes/health";
import { logsRoute } from "./routes/logs";
import { me } from "./routes/me";
import { plansRoute } from "./routes/plans";
import { pointsRoute } from "./routes/points";
import { redemptionsRoute } from "./routes/redemptions";
import { rewardsRoute } from "./routes/rewards";
import { settingsRoute } from "./routes/settings";
import { testLogin } from "./routes/test-login";

const REQUIRED_AUTH_VARS = ["BETTER_AUTH_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] as const;

export type AppEnv = {
  Bindings: Env;
  Variables: { auth: Auth; user: SessionUser };
};

export function createApp() {
  const app = new Hono<AppEnv>().basePath("/api");

  app.use(async (c, next) => {
    c.set("auth", createAuth(c.env));
    await next();
  });

  app.on(["GET", "POST"], "/auth/*", (c) => {
    const missing = REQUIRED_AUTH_VARS.filter((key) => !c.env[key]);
    if (missing.length > 0) {
      return c.json(
        {
          error: {
            code: "config_missing",
            message: `Login não configurado: defina ${missing.join(", ")} no .dev.vars (ver .dev.vars.example)`,
          },
        },
        500,
      );
    }
    return c.var.auth.handler(c.req.raw);
  });

  app.route("/health", health);
  app.route("/me", me);
  app.route("/cycles", cyclesRoute);
  app.route("/groups", groupsRoute);
  app.route("/goals", goalsRoute);
  app.route("/rewards", rewardsRoute);
  app.route("/logs", logsRoute);
  app.route("/points", pointsRoute);
  app.route("/plans", plansRoute);
  app.route("/settings", settingsRoute);
  app.route("/dashboard", dashboardRoute);
  app.route("/redemptions", redemptionsRoute);
  app.route("/data", backupRoute);

  app.use("/test/*", async (c, next) => {
    if (c.env.ENVIRONMENT !== "test") return c.notFound();
    await next();
  });
  app.route("/test/login", testLogin);

  app.notFound((c) => c.json({ error: { code: "not_found", message: "Rota não encontrada" } }, 404));

  app.onError((err, c) => {
    if (err instanceof HttpError) {
      return c.json(
        { error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) } },
        err.status,
      );
    }
    console.error(err);
    return c.json({ error: { code: "internal", message: "Erro interno" } }, 500);
  });

  return app;
}
