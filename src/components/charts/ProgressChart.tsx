import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DashboardResponse } from "../../../shared/dashboard";
import { formatPercent, formatShortDate } from "../../lib/format";

type Point = DashboardResponse["series"][number];

/** Progresso geral acumulado × ritmo ideal (um único eixo, em %). */
export function ProgressChart({ series }: { series: Point[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={series} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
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
          domain={[0, 1]}
          ticks={[0, 0.25, 0.5, 0.75, 1]}
          tickFormatter={formatPercent}
          tick={{ fill: "var(--viz-text-secondary)", fontSize: 12 }}
          axisLine={false}
          tickLine={false}
          width={44}
        />
        <Tooltip
          cursor={{ stroke: "var(--viz-axis)" }}
          contentStyle={{ background: "var(--viz-surface)", border: "1px solid var(--viz-grid)", borderRadius: 8 }}
          labelFormatter={(d) => formatShortDate(String(d))}
          formatter={(v, name) => [formatPercent(Number(v)), name]}
        />
        <Legend
          iconType="plainline"
          wrapperStyle={{ fontSize: 13 }}
          formatter={(value) => <span style={{ color: "var(--viz-text-secondary)" }}>{value}</span>}
        />
        <Line
          name="Ritmo ideal"
          dataKey="ideal"
          stroke="var(--viz-reference)"
          strokeWidth={2}
          strokeDasharray="4 4"
          dot={false}
          activeDot={false}
          isAnimationActive={false}
        />
        <Line
          name="Seu progresso"
          dataKey="overall"
          stroke="var(--viz-series-1)"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4, stroke: "var(--viz-surface)", strokeWidth: 2 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
