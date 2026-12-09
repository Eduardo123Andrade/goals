import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DashboardResponse } from "../../../shared/dashboard";
import { formatNumber, formatShortDate } from "../../lib/format";

type Point = DashboardResponse["series"][number];

/** Pontos ganhos por dia (uma série: sem legenda). */
export function PointsChart({ series }: { series: Point[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={series} margin={{ top: 8, right: 16, bottom: 0, left: 0 }} barCategoryGap={2}>
        <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
        <XAxis
          dataKey="date"
          tickFormatter={formatShortDate}
          tick={{ fill: "var(--viz-text-secondary)", fontSize: 12 }}
          axisLine={{ stroke: "var(--viz-axis)" }}
          tickLine={false}
          minTickGap={24}
        />
        <YAxis
          allowDecimals={false}
          tickFormatter={formatNumber}
          tick={{ fill: "var(--viz-text-secondary)", fontSize: 12 }}
          axisLine={false}
          tickLine={false}
          width={44}
        />
        <Tooltip
          cursor={{ fill: "var(--viz-hover)" }}
          contentStyle={{ background: "var(--viz-surface)", border: "1px solid var(--viz-grid)", borderRadius: 8 }}
          labelFormatter={(d) => formatShortDate(String(d))}
          formatter={(v) => [`${formatNumber(Number(v))} pts`, "Pontos"]}
        />
        <Bar
          dataKey="points"
          name="Pontos"
          fill="var(--viz-series-1)"
          radius={[4, 4, 0, 0]}
          maxBarSize={24}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
