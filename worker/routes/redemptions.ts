import { and, desc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { redemptionCreateSchema } from "../../shared/schemas";
import type { AppEnv } from "../app";
import { getDb } from "../db/client";
import { redemptions } from "../db/schema";
import { conflict, notFound, parseBody } from "../lib/http";
import { toRedemption } from "../lib/serialize";
import { requireAuth } from "../middleware/auth";
import { findOwnReward } from "./rewards";

export const redemptionsRoute = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/", async (c) => {
    const db = getDb(c.env.DB);
    const rows = await db.query.redemptions.findMany({
      where: eq(redemptions.userId, c.var.user.id),
      orderBy: [desc(redemptions.createdAt), desc(sql`rowid`)],
    });
    return c.json(rows.map(toRedemption));
  })
  .post("/", async (c) => {
    const { rewardId } = await parseBody(c, redemptionCreateSchema);
    const userId = c.var.user.id;
    const db = getDb(c.env.DB);
    const reward = await findOwnReward(db, userId, rewardId);
    if (!reward.active) throw conflict("Esta recompensa está oculta");

    // Um único INSERT ... SELECT ... WHERE saldo >= custo: a checagem e a gravação são atômicas,
    // então dois resgates simultâneos não conseguem deixar o saldo negativo.
    const id = crypto.randomUUID();
    const result = await c.env.DB.prepare(
      `INSERT INTO redemptions (id, user_id, reward_id, name, icon, cost)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6
       WHERE (SELECT coalesce(sum(points), 0) FROM logs WHERE user_id = ?2)
           + (SELECT coalesce(sum(awarded), 0) FROM day_plans WHERE user_id = ?2)
           - (SELECT coalesce(sum(cost), 0) FROM redemptions WHERE user_id = ?2) >= ?6`,
    )
      .bind(id, userId, reward.id, reward.name, reward.icon, reward.cost)
      .run();
    if (result.meta.changes === 0) throw conflict("Saldo insuficiente para esta recompensa");

    const row = await db.query.redemptions.findFirst({ where: eq(redemptions.id, id) });
    if (!row) throw new Error("resgate não encontrado após inserir");
    return c.json(toRedemption(row), 201);
  })
  .delete("/:id", async (c) => {
    // Desfaz um resgate (devolve os pontos), para corrigir cliques por engano.
    const db = getDb(c.env.DB);
    const row = await db.query.redemptions.findFirst({
      where: and(eq(redemptions.id, c.req.param("id")), eq(redemptions.userId, c.var.user.id)),
    });
    if (!row) throw notFound("Resgate");
    await db.delete(redemptions).where(eq(redemptions.id, row.id));
    return c.body(null, 204);
  });
