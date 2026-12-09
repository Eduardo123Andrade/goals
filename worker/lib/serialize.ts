import type { Cycle, Goal, Group, Reward } from "../../shared/schemas";
import type { cycles, goals, groups, rewards } from "../db/schema";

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
  sort: r.sort,
});

export const toReward = (r: Row<typeof rewards>): Reward => ({
  id: r.id,
  name: r.name,
  cost: r.cost,
  icon: r.icon,
  active: r.active,
});
