import { z } from "zod";
import { goalModes } from "./schemas";

// Formato do arquivo de exportação/importação (por usuário).

const isoDate = z.iso.date();
const int = z.number().int();
const nonNeg = int.min(0);

const logSchema = z.object({
  date: isoDate,
  kind: z.enum(["progress", "bonus", "early_bonus"]),
  amount: int,
  position: nonNeg.nullable(),
  points: int,
  note: z.string().max(500).nullable(),
  createdAt: nonNeg,
});

const goalSchema = z.object({
  /** Identifica a meta dentro do arquivo (planos do dia apontam para ela). */
  key: z.string().optional(),
  name: z.string().min(1).max(120),
  target: int.min(1),
  unit: z.string().min(1).max(30),
  mode: z.enum(goalModes),
  pointsPerUnit: nonNeg,
  completionBonus: nonNeg,
  // Opcionais: arquivos exportados antes do prazo existir continuam válidos.
  startDate: isoDate.nullable().default(null),
  dueDate: isoDate.nullable().default(null),
  earlyBonus: nonNeg.default(0),
  lockAfterDue: z.boolean().default(false),
  sort: int,
  logs: z.array(logSchema),
});

const groupSchema = z.object({
  name: z.string().min(1).max(120),
  weight: nonNeg,
  icon: z.string().max(16).nullable(),
  sort: int,
  goals: z.array(goalSchema),
});

const cycleSchema = z
  .object({
    name: z.string().min(1).max(120),
    startDate: isoDate,
    endDate: isoDate,
    status: z.enum(["active", "closed"]),
    groups: z.array(groupSchema),
  })
  .refine((c) => c.endDate >= c.startDate, { message: "Data final antes da inicial", path: ["endDate"] });

export const backupSchema = z
  .object({
    format: z.literal("metas-backup"),
    version: z.literal(1),
    exportedAt: z.string(),
    cycles: z.array(cycleSchema),
    rewards: z.array(
      z.object({
        key: z.string(),
        name: z.string().min(1).max(120),
        cost: int.min(1),
        icon: z.string().max(16).nullable(),
        active: z.boolean(),
      }),
    ),
    redemptions: z.array(
      z.object({
        rewardKey: z.string().nullable(),
        name: z.string().min(1).max(120),
        icon: z.string().max(16).nullable(),
        cost: int.min(1),
        createdAt: nonNeg,
      }),
    ),
    // Opcionais: arquivos exportados antes do plano do dia continuam válidos.
    settings: z.object({ dailyPlanBonus: nonNeg }).optional(),
    dayPlans: z
      .array(
        z.object({
          date: isoDate,
          bonus: nonNeg,
          awarded: nonNeg,
          lockedAt: nonNeg.nullable(),
          items: z.array(z.object({ goalKey: z.string(), amount: int.min(1) })),
        }),
      )
      .default([]),
  })
  .refine(
    (b) => {
      const earned = b.cycles.flatMap((c) => c.groups.flatMap((g) => g.goals.flatMap((goal) => goal.logs)));
      const dayBonus = b.dayPlans.reduce((s, p) => s + p.awarded, 0);
      const balance =
        earned.reduce((s, l) => s + l.points, 0) + dayBonus - b.redemptions.reduce((s, r) => s + r.cost, 0);
      return balance >= 0;
    },
    { message: "O arquivo gastaria mais pontos do que ganhou", path: ["redemptions"] },
  );

// Tipo de entrada: prazo e bônus antecipado são opcionais (arquivos antigos).
export type Backup = z.input<typeof backupSchema>;
export type ImportSummary = {
  cycles: number;
  goals: number;
  logs: number;
  rewards: number;
  redemptions: number;
  dayPlans: number;
};
