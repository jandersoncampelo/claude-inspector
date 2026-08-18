import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import type { TokenAnalyticsTotals } from '../types/ipc';

interface TokenDonutChartProps {
  totals: TokenAnalyticsTotals;
  /** Outer diameter in px. */
  size?: number;
}

const COLORS = ['#3b82f6', '#22c55e', '#64748b', '#a78bfa'];

export function TokenDonutChart({ totals, size = 200 }: TokenDonutChartProps) {
  const data = [
    { name: 'Input', value: totals.inputTokens },
    { name: 'Output', value: totals.outputTokens },
    { name: 'Cache Read', value: totals.cacheReadTokens },
    { name: 'Cache Write', value: totals.cacheWriteTokens },
  ].filter((d) => d.value > 0);

  const total =
    totals.inputTokens +
    totals.outputTokens +
    totals.cacheReadTokens +
    totals.cacheWriteTokens;

  if (total === 0) {
    return (
      <p className="text-slate-500 text-sm text-center py-8">No token data.</p>
    );
  }

  return (
    <div className="flex items-center gap-6">
      <ResponsiveContainer width={size} height={size}>
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            cx="50%"
            cy="50%"
            innerRadius={size * 0.275}
            outerRadius={size * 0.425}
            paddingAngle={2}
          >
            {data.map((_, i) => (
              <Cell key={i} fill={COLORS[i % COLORS.length]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{
              backgroundColor: '#1e293b',
              border: '1px solid #334155',
              borderRadius: 8,
              fontSize: 12,
            }}
            formatter={(value: number) => value.toLocaleString()}
          />
        </PieChart>
      </ResponsiveContainer>

      <div className="space-y-2">
        <div className="text-lg font-bold text-white">
          {total.toLocaleString()}
          <span className="text-xs text-slate-500 ml-1">total tokens</span>
        </div>
        {data.map((d, i) => (
          <div key={d.name} className="flex items-center gap-2 text-xs">
            <div
              className="w-3 h-3 rounded-sm"
              style={{ backgroundColor: COLORS[i % COLORS.length] }}
            />
            <span className="text-slate-400">{d.name}</span>
            <span className="text-slate-300 font-mono">
              {d.value.toLocaleString()}
            </span>
            <span className="text-slate-600">
              ({((d.value / total) * 100).toFixed(1)}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
