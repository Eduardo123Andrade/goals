import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(sql`(unixepoch('subsec') * 1000)`),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`)
    .$onUpdate(() => new Date()),
};

// ---------- Better Auth ----------

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  ...timestamps,
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    ...timestamps,
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

// ---------- Domínio ----------

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const owner = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

export const cycles = sqliteTable(
  "cycles",
  {
    id: id(),
    userId: owner(),
    name: text("name").notNull(),
    startDate: text("start_date").notNull(), // YYYY-MM-DD
    endDate: text("end_date").notNull(), // YYYY-MM-DD
    status: text("status", { enum: ["active", "closed"] })
      .notNull()
      .default("active"),
    ...timestamps,
  },
  (t) => [index("cycles_user_idx").on(t.userId)],
);

export const groups = sqliteTable(
  "groups",
  {
    id: id(),
    userId: owner(),
    cycleId: text("cycle_id")
      .notNull()
      .references(() => cycles.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    weight: integer("weight").notNull(),
    icon: text("icon"),
    sort: integer("sort").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("groups_cycle_idx").on(t.cycleId), index("groups_user_idx").on(t.userId)],
);

export const goals = sqliteTable(
  "goals",
  {
    id: id(),
    userId: owner(),
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    target: integer("target").notNull(),
    unit: text("unit").notNull(),
    mode: text("mode", { enum: ["count", "position"] }).notNull(),
    pointsPerUnit: integer("points_per_unit").notNull(),
    completionBonus: integer("completion_bonus").notNull().default(0),
    /** Início opcional (YYYY-MM-DD): registros com data anterior são recusados. */
    startDate: text("start_date"),
    /** Prazo opcional (YYYY-MM-DD). Concluir antes dele credita `earlyBonus`. */
    dueDate: text("due_date"),
    earlyBonus: integer("early_bonus").notNull().default(0),
    /** Com prazo definido, recusa registros com data depois dele (metas semanais, por exemplo). */
    lockAfterDue: integer("lock_after_due", { mode: "boolean" }).notNull().default(false),
    sort: integer("sort").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("goals_group_idx").on(t.groupId), index("goals_user_idx").on(t.userId)],
);

export const rewards = sqliteTable(
  "rewards",
  {
    id: id(),
    userId: owner(),
    name: text("name").notNull(),
    cost: integer("cost").notNull(),
    icon: text("icon"),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    ...timestamps,
  },
  (t) => [index("rewards_user_idx").on(t.userId)],
);

/**
 * Registros de progresso. `kind = "bonus"` é o crédito do bônus de conclusão e
 * `kind = "early_bonus"` o do bônus por concluir antes do prazo (ambos com amount 0). `points` é gravado no momento do registro.
 */
export const logs = sqliteTable(
  "logs",
  {
    id: id(),
    userId: owner(),
    goalId: text("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    date: text("date").notNull(), // YYYY-MM-DD (data local do usuário)
    kind: text("kind", { enum: ["progress", "bonus", "early_bonus"] }).notNull(),
    amount: integer("amount").notNull(),
    position: integer("position"),
    points: integer("points").notNull(),
    note: text("note"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(sql`(unixepoch('subsec') * 1000)`),
  },
  (t) => [
    index("logs_goal_idx").on(t.goalId),
    index("logs_user_date_idx").on(t.userId, t.date),
    // Garante no banco que o bônus de uma meta existe no máximo uma vez.
    uniqueIndex("logs_one_bonus_per_goal").on(t.goalId).where(sql`kind = 'bonus'`),
    uniqueIndex("logs_one_early_bonus_per_goal").on(t.goalId).where(sql`kind = 'early_bonus'`),
  ],
);

/** Resgates. Nome e custo são copiados para o histórico não mudar se a recompensa for editada/apagada. */
export const redemptions = sqliteTable(
  "redemptions",
  {
    id: id(),
    userId: owner(),
    rewardId: text("reward_id").references(() => rewards.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    icon: text("icon"),
    cost: integer("cost").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(sql`(unixepoch('subsec') * 1000)`),
  },
  (t) => [index("redemptions_user_idx").on(t.userId)],
);

/** Configurações do usuário (uma linha por usuário, criada sob demanda). */
export const settings = sqliteTable("settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  dailyPlanBonus: integer("daily_plan_bonus").notNull().default(20),
  ...timestamps,
});

/**
 * Plano do dia: metas com a quantidade a fazer naquela data. `bonus` é copiado das
 * configurações quando o plano é salvo; `awarded` é o bônus creditado (0 ou `bonus`) quando
 * todos os itens foram cumpridos. `lockedAt` marca o primeiro registro do dia: daí em diante o
 * plano não muda.
 */
export const dayPlans = sqliteTable(
  "day_plans",
  {
    id: id(),
    userId: owner(),
    date: text("date").notNull(), // YYYY-MM-DD
    bonus: integer("bonus").notNull(),
    awarded: integer("awarded").notNull().default(0),
    lockedAt: integer("locked_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (t) => [uniqueIndex("day_plans_user_date").on(t.userId, t.date)],
);

export const dayPlanItems = sqliteTable(
  "day_plan_items",
  {
    id: id(),
    userId: owner(),
    planId: text("plan_id")
      .notNull()
      .references(() => dayPlans.id, { onDelete: "cascade" }),
    goalId: text("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
  },
  (t) => [
    uniqueIndex("day_plan_items_plan_goal").on(t.planId, t.goalId),
    index("day_plan_items_goal_idx").on(t.goalId),
  ],
);
