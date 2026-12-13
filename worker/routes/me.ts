import { Hono } from "hono";
import type { AppEnv } from "../app";
import { requireAuth } from "../middleware/auth";

export const me = new Hono<AppEnv>().use(requireAuth).get("/", (c) => {
  const { id, name, email, image } = c.var.user;
  return c.json({ id, name, email, image: image ?? null });
});
