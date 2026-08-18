// apps/claude-inspector/src/components/hours-heatmap.tsx

import { useState, useCallback } from 'react';
import type { HourlyEntry } from '../types/ipc';

interface HoursHeatmapProps {
  data: HourlyEntry[];
}

interface TooltipData {
  date: string;
  hour: number;
  cost: number;
  estimated: number;
  sessions: number;
  x: number;
  y: number;
}

const HOUR_LABELS = Array.from({ length: 24 }, (_, i) => String(i));

const LEVEL_STYLES: Record<number, React.CSSProperties> = {
  0: { background: 'rgba(30, 41, 59, 0.25)', border: '1px solid rgba(30, 41, 59, 0.15)' },
  1: { background: 'linear-gradient(135deg, rgba(34, 211, 238, 0.15), rgba(34, 211, 238, 0.25))', border: '1px solid rgba(34, 211, 238, 0.08)' },
  2: { background: 'linear-gradient(135deg, rgba(34, 211, 238, 0.4), rgba(96, 165, 250, 0.55))', border: '1px solid rgba(34, 211, 238, 0.12)' },
  3: { background: 'linear-gradient(135deg, rgba(251, 191, 36, 0.55), rgba(249, 158, 11, 0.7))', border: '1px solid rgba(251, 191, 36, 0.15)' },
  4: { background: 'linear-gradient(135deg, rgba(251, 113, 133, 0.7), rgba(244, 63, 94, 0.85))', border: '1px solid rgba(251, 113, 133, 0.2)' },
};

function getLevel(cost: number, maxCost: number): number {
  if (cost === 0 || maxCost === 0) return 0;
  const ratio = cost / maxCost;
  if (ratio <= 0.2) return 1;
  if (ratio <= 0.4) return 2;
  if (ratio <= 0.65) return 3;
  return 4;
}

function formatDate(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function HoursHeatmap({ data }: HoursHeatmapProps) {
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);

  // Group by date, take last 30 dates with data
  const byDate = new Map<string, Map<number, { cost: number; estimated: number; sessions: number }>>();
  for (const entry of data) {
    if (!byDate.has(entry.date)) byDate.set(entry.date, new Map());
    const hourMap = byDate.get(entry.date)!;
    const existing = hourMap.get(entry.hour) ?? { cost: 0, estimated: 0, sessions: 0 };
    existing.cost += entry.costUSD;
    existing.estimated += entry.estimatedCostUSD;
    existing.sessions += entry.sessions;
    hourMap.set(entry.hour, existing);
  }

  const dates = Array.from(byDate.keys())
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 30);

  if (dates.length === 0) {
    return <p className="text-slate-500 text-sm text-center py-8">No hourly data available.</p>;
  }

  // Find max cost for intensity normalization
  let maxCost = 0;
  for (const [, hourMap] of byDate) {
    for (const [, val] of hourMap) {
      const total = val.cost + val.estimated;
      if (total > maxCost) maxCost = total;
    }
  }

  const handleMouseEnter = useCallback((e: React.MouseEvent, date: string, hour: number, cost: number, estimated: number, sessions: number) => {
    setTooltip({ date, hour, cost, estimated, sessions, x: e.clientX, y: e.clientY });
  }, []);

  const handleMouseLeave = useCallback(() => setTooltip(null), []);

  return (
    <div className="relative">
      {/* The only legitimately sideways-scrolling region in the console: 24 hour
          columns can't be squeezed into a 380px panel, so this one keeps its bar. */}
      <div className="scroll-x">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '90px repeat(24, 1fr)',
            gap: '3px',
            minWidth: '600px',
          }}
        >
          {/* Header row */}
          <div />
          {HOUR_LABELS.map((h) => (
            <div key={h} className="text-center text-[10px] text-slate-500">{h}</div>
          ))}

          {/* Data rows */}
          {dates.map((date) => {
            const hourMap = byDate.get(date)!;
            return (
              <div key={date} style={{ display: 'contents' }}>
                <div className="text-xs text-slate-400 flex items-center pr-2 truncate">
                  {formatDate(date)}
                </div>
                {Array.from({ length: 24 }, (_, hour) => {
                  const val = hourMap.get(hour) ?? { cost: 0, estimated: 0, sessions: 0 };
                  const totalCost = val.cost + val.estimated;
                  const level = getLevel(totalCost, maxCost);
                  return (
                    <div
                      key={hour}
                      style={{
                        ...LEVEL_STYLES[level],
                        height: '22px',
                        borderRadius: '3px',
                        cursor: val.sessions > 0 ? 'pointer' : 'default',
                        transition: 'transform 0.15s ease',
                      }}
                      onMouseEnter={(e) => handleMouseEnter(e, date, hour, val.cost, val.estimated, val.sessions)}
                      onMouseLeave={handleMouseLeave}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Tooltip */}
      {tooltip && (
        <div
          style={{
            position: 'fixed',
            left: Math.min(tooltip.x + 14, window.innerWidth - 200),
            top: Math.min(tooltip.y - 12, window.innerHeight - 100),
            zIndex: 50,
          }}
          className="bg-slate-800 border border-slate-700 rounded-lg shadow-xl p-3 text-xs pointer-events-none"
        >
          <div className="text-slate-200 font-medium">{formatDate(tooltip.date)}</div>
          <div className="text-slate-400">{`${tooltip.hour}:00 — ${tooltip.hour + 1}:00`}</div>
          <div className="text-amber-400 font-mono mt-1">
            ${(tooltip.cost + tooltip.estimated).toFixed(4)}
            {tooltip.estimated > 0 && (
              <span className="text-slate-500 italic ml-1">(~${tooltip.estimated.toFixed(2)} est.)</span>
            )}
          </div>
          <div className="text-slate-400">{tooltip.sessions} session{tooltip.sessions !== 1 ? 's' : ''}</div>
        </div>
      )}
    </div>
  );
}
