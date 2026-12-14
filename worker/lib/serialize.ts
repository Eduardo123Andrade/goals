import type { Cycle, Goal, Group, LogEntry, Redemption, Reward } from "../../shared/schemas";
import type { cycles, goals, groups, logs, redemptions, rewards } from "../db/schema";

type Row<T extends { $inferSelect: unknown }> = T["$inferSelect"];

export const toCycle = (r: Row<typeof cycles>): Cycle => ({
  id: r.id,
  name: r.name,
  startDate: r.startDate,
  endDate: r.endDate,
  status: r.status,
});

export const toGroup = (r: Row<typeof groups>): Group => ({
  id: r.id,
  cycleId: r.cycleId,
  name: r.name,
  weight: r.weight,
  icon: r.icon,
  sort: r.sort,
});

export const toGoal = (r: Row<typeof goals>): Goal => ({
  id: r.id,
  groupId: r.groupId,
  name: r.name,
  target: r.target,
  unit: r.unit,
  mode: r.mode,
  pointsPerUnit: r.pointsPerUnit,
  completionBonus: r.completionBonus,
  startDate: r.startDate,
  dueDate: r.dueDate,
  earlyBonus: r.earlyBonus,
  lockAfterDue: r.lockAfterDue,
  sort: r.sort,
});

export const toReward = (r: Row<typeof rewards>): Reward => ({
  id: r.id,
  name: r.name,
  cost: r.cost,
  icon: r.icon,
  active: r.active,
});

export const toLog = (r: Row<typeof logs>): LogEntry => ({
  id: r.id,
  goalId: r.goalId,
  date: r.date,
  kind: r.kind,
  amount: r.amount,
  position: r.position,
  points: r.points,
  note: r.note,
  createdAt: r.createdAt.getTime(),
});

export const toRedemption = (r: Row<typeof redemptions>): Redemption => ({
  id: r.id,
  rewardId: r.rewardId,
  name: r.name,
  icon: r.icon,
  cost: r.cost,
  createdAt: r.createdAt.getTime(),
});
