import { Hono } from "hono";
import { settingsUpdateSchema } from "../../shared/schemas";
import type { AppEnv } from "../app";
import { getDb } from "../db/client";
import { settings } from "../db/schema";
import { parseBody } from "../lib/http";
import { requireAuth } from "../middleware/auth";
import { loadSettings } from "../services/day-plan-store";

export const settingsRoute = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/", async (c) => c.json(await loadSettings(getDb(c.env.DB), c.var.user.id)))
  .patch("/", async (c) => {
    const data = await parseBody(c, settingsUpdateSchema);
    const db = getDb(c.env.DB);
    await db
      .insert(settings)
      .values({ userId: c.var.user.id, ...data })
      .onConflictDoUpdate({ target: settings.userId, set: data });
    return c.json(await loadSettings(db, c.var.user.id));
  });
