// Formato da resposta de GET /api/dashboard/:cycleId (calculada em worker/services/dashboard.ts).

export type GoalStatus = "done" | "ahead" | "behind";

export type DashboardGoal = {
  id: string;
  name: string;
  unit: string;
  target: number;
  progress: number;
  ratio: number;
  completed: boolean;
  remaining: number;
  perDay: number | null;
  status: GoalStatus;
};

export type DashboardGroup = {
  id: string;
  name: string;
  icon: string | null;
  weight: number;
  ratio: number;
  goals: DashboardGoal[];
};

export type Dashboard = {
  overall: number;
  time: { total: number; elapsed: number; left: number; ratio: number };
  cyclePoints: number;
  groups: DashboardGroup[];
  series: { date: string; points: number; overall: number; ideal: number }[];
};

export type DashboardResponse = Dashboard & {
  cycle: { id: string; name: string; startDate: string; endDate: string; status: "active" | "closed" };
  today: string;
  balance: number;
};
