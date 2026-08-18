// apps/claude-inspector/src/components/calendar-heatmap.tsx

import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import type { TokenDailyEntry } from '../types/ipc';

/** Keep in sync with --heat-cell / --heat-gap / --day-label-col in tokens/spacing.css. */
const CELL = 18;
const GAP = 3;
const LABEL_COL = 32; // 28px day-label column + 4px margin
const MIN_WEEKS = 4;
const MAX_WEEKS = 26;

/**
 * How many week columns fit a given content width.
 *
 * The grid used to be pinned at 16 weeks, which measured 365px. In a 380px
 * column that already had 8px taken by a vertical scrollbar it overflowed by a
 * hair, and the panel grew a horizontal scrollbar purely as a rounding artifact.
 */
function weeksThatFit(width: number): number {
  if (width <= 0) return 0;
  // n cells + (n-1) gaps + the label column must fit, so solve for n.
  const n = Math.floor((width - LABEL_COL + GAP) / (CELL + GAP));
  return Math.max(MIN_WEEKS, Math.min(MAX_WEEKS, n));
}

interface CalendarHeatmapProps {
  data: TokenDailyEntry[];
}

interface TooltipData {
  date: string;
  cost: number;
  estimated: number;
  sessions: number;
  x: number;
  y: number;
}

const DAY_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'];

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
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

function formatMonthLabel(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short' });
}

/** Get ISO day of week: Mon=0, Tue=1, ..., Sun=6 */
function isoDayOfWeek(date: Date): number {
  return (date.getDay() + 6) % 7;
}

interface WeekColumn {
  dates: (string | null)[]; // 7 slots, null = empty
  monthLabel?: string;
}

function buildCalendarGrid(numWeeks: number): WeekColumn[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayIsoDay = isoDayOfWeek(today);

  // End of current week (Sunday)
  const endDate = new Date(today);
  endDate.setDate(endDate.getDate() + (6 - todayIsoDay));

  // Start of grid
  const startDate = new Date(endDate);
  startDate.setDate(startDate.getDate() - (numWeeks * 7 - 1));

  const weeks: WeekColumn[] = [];
  const cursor = new Date(startDate);
  let lastMonth = -1;

  for (let w = 0; w < numWeeks; w++) {
    const week: WeekColumn = { dates: [] };

    for (let d = 0; d < 7; d++) {
      if (cursor > today) {
        week.dates.push(null);
      } else {
        const dateStr = cursor.toISOString().slice(0, 10);
        week.dates.push(dateStr);

        // Track month transitions for labels
        if (cursor.getMonth() !== lastMonth && d === 0) {
          week.monthLabel = formatMonthLabel(dateStr);
          lastMonth = cursor.getMonth();
        }
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  }

  return weeks;
}

export function CalendarHeatmap({ data }: CalendarHeatmapProps) {
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  // 0 until measured, so the first paint doesn't flash a wrong week count.
  const [numWeeks, setNumWeeks] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const observer = new ResizeObserver(([entry]) => {
      setNumWeeks(weeksThatFit(entry.contentRect.width));
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  // Build date → data lookup
  const dataMap = useMemo(() => {
    const m = new Map<string, { cost: number; estimated: number; sessions: number }>();
    for (const entry of data) {
      const existing = m.get(entry.date) ?? { cost: 0, estimated: 0, sessions: 0 };
      existing.cost += entry.costUSD;
      existing.estimated += entry.estimatedCostUSD;
      existing.sessions += entry.sessions;
      m.set(entry.date, existing);
    }
    return m;
  }, [data]);

  const weeks = useMemo(() => buildCalendarGrid(numWeeks), [numWeeks]);

  const todayStr = new Date().toISOString().slice(0, 10);

  // Find max cost for intensity normalization
  let maxCost = 0;
  for (const [, val] of dataMap) {
    const total = val.cost + val.estimated;
    if (total > maxCost) maxCost = total;
  }

  const handleMouseEnter = useCallback(
    (e: React.MouseEvent, dateStr: string) => {
      const val = dataMap.get(dateStr) ?? { cost: 0, estimated: 0, sessions: 0 };
      setTooltip({ date: dateStr, cost: val.cost, estimated: val.estimated, sessions: val.sessions, x: e.clientX, y: e.clientY });
    },
    [dataMap]
  );

  const handleMouseLeave = useCallback(() => setTooltip(null), []);

  // The host div renders in every state, empty included — it's what ResizeObserver
  // measures, and an early return would leave the observer permanently unattached
  // on the load path where the data arrives after mount.
  return (
    <div className="relative" ref={hostRef}>
      {data.length === 0 ? (
        <p className="text-slate-500 text-sm text-center py-8">No daily data available.</p>
      ) : (
        numWeeks > 0 && (
          <>
            {/* Month labels */}
            <div style={{ display: 'flex', marginLeft: `${LABEL_COL}px`, marginBottom: '4px', gap: `${GAP}px` }}>
              {weeks.map((week, i) => (
                <div key={i} style={{ width: `${CELL}px`, flexShrink: 0 }} className="text-[10px] text-slate-500">
                  {week.monthLabel ?? ''}
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '0px' }}>
              {/* Day labels */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: `${GAP}px`, marginRight: '4px', width: `${LABEL_COL - 4}px` }}>
                {DAY_LABELS.map((label, i) => (
                  <div key={i} style={{ height: `${CELL}px` }} className="text-[10px] text-slate-500 flex items-center">
                    {label}
                  </div>
                ))}
              </div>

              {/* Grid */}
              <div style={{ display: 'flex', gap: `${GAP}px` }}>
                {weeks.map((week, wi) => (
                  <div key={wi} style={{ display: 'flex', flexDirection: 'column', gap: `${GAP}px` }}>
                    {week.dates.map((dateStr, di) => {
                      if (!dateStr) {
                        return <div key={di} style={{ width: `${CELL}px`, height: `${CELL}px`, visibility: 'hidden' }} />;
                      }

                      const val = dataMap.get(dateStr) ?? { cost: 0, estimated: 0, sessions: 0 };
                      const totalCost = val.cost + val.estimated;
                      const level = getLevel(totalCost, maxCost);
                      const isToday = dateStr === todayStr;

                      return (
                        <div
                          key={di}
                          style={{
                            ...LEVEL_STYLES[level],
                            width: `${CELL}px`,
                            height: `${CELL}px`,
                            borderRadius: '3px',
                            cursor: 'pointer',
                            transition: 'transform 0.15s ease',
                            ...(isToday ? { outline: '2px solid rgba(34, 211, 238, 0.5)', outlineOffset: '1px' } : {}),
                          }}
                          onMouseEnter={(e) => handleMouseEnter(e, dateStr)}
                          onMouseLeave={handleMouseLeave}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {/* Legend */}
            <div className="flex items-center gap-2 mt-3 justify-end">
              <span className="text-[10px] text-slate-500">Less</span>
              {[0, 1, 2, 3, 4].map((level) => (
                <div key={level} style={{ ...LEVEL_STYLES[level], width: '14px', height: '14px', borderRadius: '3px' }} />
              ))}
              <span className="text-[10px] text-slate-500">More</span>
            </div>
          </>
        )
      )}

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
