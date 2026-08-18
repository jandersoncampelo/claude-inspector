import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import type { TokenDailyEntry } from '../types/ipc';

interface TokenLineChartProps {
  data: TokenDailyEntry[];
  /** Number of px, or a percentage like "100%" to fill a flex parent. */
  height?: number | `${number}%`;
}

function formatK(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return String(n);
}

export function TokenLineChart({ data, height = 300 }: TokenLineChartProps) {
  if (data.length === 0) {
    return (
      <p className="text-slate-500 text-sm text-center py-8">
        No data for this period.
      </p>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
        <XAxis
          dataKey="date"
          tick={{ fontSize: 11, fill: '#94a3b8' }}
          tickFormatter={(d: string) => d.slice(5)}
        />
        <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} tickFormatter={formatK} />
        <Tooltip
          contentStyle={{
            backgroundColor: '#1e293b',
            border: '1px solid #334155',
            borderRadius: 8,
            fontSize: 12,
          }}
          formatter={(value: number, name: string) => [
            value.toLocaleString(),
            name,
          ]}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Line
          type="monotone"
          dataKey="inputTokens"
          name="Input"
          stroke="#3b82f6"
          dot={false}
          strokeWidth={2}
        />
        <Line
          type="monotone"
          dataKey="outputTokens"
          name="Output"
          stroke="#22c55e"
          dot={false}
          strokeWidth={2}
        />
        <Line
          type="monotone"
          dataKey="cacheReadTokens"
          name="Cache Read"
          stroke="#64748b"
          dot={false}
          strokeWidth={1.5}
          strokeDasharray="4 2"
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
