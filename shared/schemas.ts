import { z } from "zod";

// Validações compartilhadas entre a API (worker/) e o front (src/).

const isoDate = z.iso.date({ error: "Data inválida (use AAAA-MM-DD)" });
const name = z.string().trim().min(1, "Obrigatório").max(120, "Máximo de 120 caracteres");
const icon = z.string().trim().max(16).nullish();
const positiveInt = (max: number) =>
  z.number({ error: "Número inválido" }).int("Use um número inteiro").min(1, "Mínimo 1").max(max);
const nonNegativeInt = (max: number) =>
  z.number({ error: "Número inválido" }).int("Use um número inteiro").min(0, "Não pode ser negativo").max(max);

const cycleFields = z.object({ name, startDate: isoDate, endDate: isoDate });

const endAfterStart = (v: { startDate?: string; endDate?: string }) =>
  !v.startDate || !v.endDate || v.endDate >= v.startDate;
const endAfterStartIssue = { message: "A data final deve ser igual ou posterior à inicial", path: ["endDate"] };

export const cycleCreateSchema = cycleFields.refine(endAfterStart, endAfterStartIssue);
export const cycleUpdateSchema = cycleFields.partial().refine(endAfterStart, endAfterStartIssue);

export const groupCreateSchema = z.object({
  cycleId: z.string().min(1),
  name,
  weight: nonNegativeInt(1000),
  icon,
});
export const groupUpdateSchema = groupCreateSchema.omit({ cycleId: true }).extend({ sort: z.number().int() }).partial();

export const goalModes = ["count", "position"] as const;
const goalFields = z.object({
  groupId: z.string().min(1),
  name,
  target: positiveInt(1_000_000),
  unit: z.string().trim().min(1, "Obrigatório").max(30),
  mode: z.enum(goalModes),
  pointsPerUnit: nonNegativeInt(100_000),
  completionBonus: nonNegativeInt(1_000_000),
  /** Início opcional: registros com data anterior são recusados (ex.: semana que ainda não começou). */
  startDate: isoDate.nullable(),
  /** Prazo opcional: concluir antes dele credita `earlyBonus`. */
  dueDate: isoDate.nullable(),
  earlyBonus: nonNegativeInt(1_000_000),
  /** Recusa registros com data depois do prazo. Sem prazo, não tem efeito. */
  lockAfterDue: z.boolean(),
});
export const goalCreateSchema = goalFields.extend({
  completionBonus: goalFields.shape.completionBonus.default(0),
  startDate: goalFields.shape.startDate.default(null),
  dueDate: goalFields.shape.dueDate.default(null),
  earlyBonus: goalFields.shape.earlyBonus.default(0),
  lockAfterDue: goalFields.shape.lockAfterDue.default(false),
});
// Sem defaults: no Zod 4, `.partial()` mantém o `.default()` e um PATCH parcial zeraria os bônus.
export const goalUpdateSchema = goalFields.omit({ groupId: true }).extend({ sort: z.number().int() }).partial();

export const rewardCreateSchema = z.object({
  name,
  cost: positiveInt(10_000_000),
  icon,
  active: z.boolean().default(true),
});
export const rewardUpdateSchema = rewardCreateSchema.partial();

export const logCreateSchema = z
  .object({
    goalId: z.string().min(1),
    date: isoDate,
    amount: z
      .number({ error: "Número inválido" })
      .int("Use um número inteiro")
      .min(1, "Mínimo 1")
      .max(100_000)
      .optional(),
    position: nonNegativeInt(1_000_000).optional(),
    note: z.string().trim().max(500).optional(),
  })
  .refine((v) => (v.amount === undefined) !== (v.position === undefined), {
    message: "Informe a quantidade ou a posição",
    path: ["amount"],
  });

export const settingsUpdateSchema = z.object({ dailyPlanBonus: nonNegativeInt(100_000) });

export const dayPlanPutSchema = z.object({
  items: z
    .array(z.object({ goalId: z.string().min(1), amount: positiveInt(100_000) }))
    .min(1, "Escolha ao menos uma meta")
    .max(50, "Máximo de 50 metas por dia")
    .refine((items) => new Set(items.map((i) => i.goalId)).size === items.length, "Meta repetida no plano"),
});

export type LogCreate = z.input<typeof logCreateSchema>;
export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;
export type DayPlanPut = z.infer<typeof dayPlanPutSchema>;
export type CycleCreate = z.infer<typeof cycleCreateSchema>;
export type CycleUpdate = z.infer<typeof cycleUpdateSchema>;
export type GroupCreate = z.infer<typeof groupCreateSchema>;
export type GroupUpdate = z.infer<typeof groupUpdateSchema>;
export type GoalCreate = z.input<typeof goalCreateSchema>;
export type GoalUpdate = z.infer<typeof goalUpdateSchema>;
export type GoalMode = (typeof goalModes)[number];
export type RewardCreate = z.input<typeof rewardCreateSchema>;
export type RewardUpdate = z.infer<typeof rewardUpdateSchema>;

// ---------- Formas de resposta da API ----------

export type Cycle = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: "active" | "closed";
};
export type Goal = {
  id: string;
  groupId: string;
  name: string;
  target: number;
  unit: string;
  mode: GoalMode;
  pointsPerUnit: number;
  completionBonus: number;
  startDate: string | null;
  dueDate: string | null;
  earlyBonus: number;
  lockAfterDue: boolean;
  sort: number;
};
export type Group = { id: string; cycleId: string; name: string; weight: number; icon: string | null; sort: number };
export type GoalWithProgress = Goal & { progress: number; completed: boolean };
export type GroupWithGoals = Group & { goals: GoalWithProgress[] };
export type CycleTree = Cycle & { groups: GroupWithGoals[] };
export type LogEntry = {
  id: string;
  goalId: string;
  date: string;
  kind: "progress" | "bonus" | "early_bonus";
  amount: number;
  position: number | null;
  points: number;
  note: string | null;
  createdAt: number;
};
export type LogCreated = {
  log: LogEntry;
  bonus: LogEntry | null;
  earlyBonus: LogEntry | null;
  /** Bônus do plano do dia creditado por este registro (o plano acabou de ser cumprido). */
  dayBonus: number | null;
  progress: number;
  completed: boolean;
};
export type LogUndone = { revokedBonus: boolean; revokedDayBonus: boolean; progress: number };
export type Settings = { dailyPlanBonus: number };
export type DayPlanItem = {
  goalId: string;
  goalName: string;
  groupName: string;
  cycleName: string;
  unit: string;
  mode: GoalMode;
  /** Quanto planejou fazer no dia. */
  amount: number;
  /** Quanto registrou na meta nesse dia. */
  done: number;
};
export type DayPlan = {
  date: string;
  bonus: number;
  /** Bônus já creditado (0 enquanto o plano não foi cumprido). */
  awarded: number;
  /** Já houve registro nesse dia: o plano não muda mais. */
  locked: boolean;
  complete: boolean;
  items: DayPlanItem[];
};
export type Points = { earned: number; spent: number; balance: number };
export type Redemption = {
  id: string;
  rewardId: string | null;
  name: string;
  icon: string | null;
  cost: number;
  createdAt: number;
};
export const redemptionCreateSchema = z.object({ rewardId: z.string().min(1) });
export type Reward = { id: string; name: string; cost: number; icon: string | null; active: boolean };

export type ApiErrorBody = {
  error: { code: string; message: string; fields?: Record<string, string> };
};
