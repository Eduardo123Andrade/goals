import { QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DashboardResponse } from "../../shared/dashboard";
import type {
  Cycle,
  CycleCreate,
  CycleTree,
  CycleUpdate,
  DayPlan,
  DayPlanPut,
  Goal,
  GoalCreate,
  GoalUpdate,
  Group,
  GroupCreate,
  GroupUpdate,
  LogCreate,
  LogCreated,
  LogEntry,
  LogUndone,
  Points,
  Redemption,
  Reward,
  RewardCreate,
  RewardUpdate,
  Settings,
  SettingsUpdate,
} from "../../shared/schemas";
import { api, apiFetch } from "./api";

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: (count, err) => count < 2 && !(err as { status?: number }).status, staleTime: 10_000 },
    },
  });
}

export const keys = {
  cycles: ["cycles"] as const,
  tree: (id: string) => ["cycles", id, "tree"] as const,
  rewards: ["rewards"] as const,
  logs: (cycleId: string, date?: string) => ["logs", cycleId, date ?? "all"] as const,
  allLogs: ["logs"] as const,
  redemptions: ["redemptions"] as const,
  points: ["points"] as const,
  dashboard: (cycleId: string, today: string) => ["cycles", cycleId, "dashboard", today] as const,
  plans: ["plans"] as const,
  plan: (date: string) => ["plans", date] as const,
  settings: ["settings"] as const,
};

export const useCycles = () => useQuery({ queryKey: keys.cycles, queryFn: () => api.get<Cycle[]>("/cycles") });

export const useCycleTree = (id: string) =>
  useQuery({ queryKey: keys.tree(id), queryFn: () => api.get<CycleTree>(`/cycles/${id}/tree`) });

export const useRewards = () => useQuery({ queryKey: keys.rewards, queryFn: () => api.get<Reward[]>("/rewards") });

/** Mutação que invalida os ciclos (lista e árvores) ao terminar. */
function useCycleMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: keys.cycles }) });
}

export const useCreateCycle = () => useCycleMutation((v: CycleCreate) => api.post<Cycle>("/cycles", v));
export const useUpdateCycle = () =>
  useCycleMutation(({ id, ...v }: CycleUpdate & { id: string }) => api.patch<Cycle>(`/cycles/${id}`, v));
export const useSetCycleStatus = () =>
  useCycleMutation(({ id, action }: { id: string; action: "close" | "reopen" }) =>
    api.post<Cycle>(`/cycles/${id}/${action}`),
  );
export const useDeleteCycle = () => useCycleMutation((id: string) => api.del(`/cycles/${id}`));

export const useCreateGroup = () => useCycleMutation((v: GroupCreate) => api.post<Group>("/groups", v));
export const useUpdateGroup = () =>
  useCycleMutation(({ id, ...v }: GroupUpdate & { id: string }) => api.patch<Group>(`/groups/${id}`, v));
export const useDeleteGroup = () => useCycleMutation((id: string) => api.del(`/groups/${id}`));

export const useCreateGoal = () => useCycleMutation((v: GoalCreate) => api.post<Goal>("/goals", v));
export const useUpdateGoal = () =>
  useCycleMutation(({ id, ...v }: GoalUpdate & { id: string }) => api.patch<Goal>(`/goals/${id}`, v));
export const useDeleteGoal = () => useCycleMutation((id: string) => api.del(`/goals/${id}`));

function useRewardMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: keys.rewards }) });
}

export const useCreateReward = () => useRewardMutation((v: RewardCreate) => api.post<Reward>("/rewards", v));
export const useUpdateReward = () =>
  useRewardMutation(({ id, ...v }: RewardUpdate & { id: string }) => api.patch<Reward>(`/rewards/${id}`, v));
export const useDeleteReward = () => useRewardMutation((id: string) => api.del(`/rewards/${id}`));

export const useLogs = (cycleId: string, date?: string) =>
  useQuery({
    queryKey: keys.logs(cycleId, date),
    queryFn: () => api.get<LogEntry[]>(`/logs?cycleId=${cycleId}${date ? `&date=${date}` : ""}`),
  });

export const usePoints = () => useQuery({ queryKey: keys.points, queryFn: () => api.get<Points>("/points") });

/** Registrar/desfazer muda progresso, registros e saldo. */
function useLogMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: keys.cycles }),
        qc.invalidateQueries({ queryKey: keys.allLogs }),
        qc.invalidateQueries({ queryKey: keys.points }),
        qc.invalidateQueries({ queryKey: keys.plans }),
      ]),
  });
}

export const useCreateLog = () => useLogMutation((v: LogCreate) => api.post<LogCreated>("/logs", v));
export const useUndoLog = () =>
  useLogMutation((id: string) => apiFetch<LogUndone>(`/logs/${id}`, { method: "DELETE" }));

/** Painel do ciclo. Fica sob a chave "cycles" para ser invalidado por cadastros e registros. */
export const useDashboard = (cycleId: string, today: string) =>
  useQuery({
    queryKey: keys.dashboard(cycleId, today),
    queryFn: () => api.get<DashboardResponse>(`/dashboard/${cycleId}?today=${today}`),
  });

export const useRedemptions = () =>
  useQuery({ queryKey: keys.redemptions, queryFn: () => api.get<Redemption[]>("/redemptions") });

/** Resgatar/desfazer muda saldo, histórico e o painel (que mostra o saldo). */
function useRedemptionMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: keys.redemptions }),
        qc.invalidateQueries({ queryKey: keys.points }),
        qc.invalidateQueries({ queryKey: keys.cycles }),
      ]),
  });
}

export const useRedeem = () =>
  useRedemptionMutation((rewardId: string) => api.post<Redemption>("/redemptions", { rewardId }));
export const useUndoRedemption = () => useRedemptionMutation((id: string) => api.del(`/redemptions/${id}`));

export const useSettings = () => useQuery({ queryKey: keys.settings, queryFn: () => api.get<Settings>("/settings") });

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: SettingsUpdate) => api.patch<Settings>("/settings", v),
    onSuccess: (data) => qc.setQueryData(keys.settings, data),
  });
}

/** Plano do dia (`null` se ainda não foi feito). */
export const useDayPlan = (date: string) =>
  useQuery({ queryKey: keys.plan(date), queryFn: () => api.get<DayPlan | null>(`/plans/${date}`) });

export function useSavePlan(date: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: DayPlanPut) => apiFetch<DayPlan>(`/plans/${date}`, { method: "PUT", body: v }),
    onSuccess: (data) => qc.setQueryData(keys.plan(date), data),
  });
}

export function useDeletePlan(date: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.del(`/plans/${date}`),
    onSuccess: () => qc.setQueryData(keys.plan(date), null),
  });
}
