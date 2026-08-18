// apps/claude-inspector/src/components/heatmap-card.tsx

import { useState } from 'react';
import { Panel } from './core/panel';
import { SegmentedToggle } from './core/segmented-toggle';
import { HoursHeatmap } from './hours-heatmap';
import { CalendarHeatmap } from './calendar-heatmap';
import type { TokenDailyEntry, HourlyEntry } from '../types/ipc';

interface HeatmapCardProps {
  daily: TokenDailyEntry[];
  hourly: HourlyEntry[];
}

export function HeatmapCard({ daily, hourly }: HeatmapCardProps) {
  const [view, setView] = useState<'days' | 'hours'>('days');

  // Deliberately not `grow`: the days grid is always exactly 7 rows tall, so its
  // natural height is deterministic. Letting it flex made it the panel that lost
  // the fight for space, and it scrolled — cutting the calendar off mid-week,
  // which is worse than any scrollbar. The other two panels in this column flex
  // around it instead.
  //
  // The cap is sized to the days view's natural height, so that view never
  // scrolls; the hours view has one row per day and does exceed it, and scrolls
  // internally rather than pushing the panels below it out of the column.
  return (
    <Panel padded maxHeight="var(--heatmap-panel-max-h)">
      <div className="flex items-center justify-between mb-3 shrink-0">
        <h2 className="text-[12.5px] font-semibold text-white">Mapa de atividade</h2>
        <SegmentedToggle
          options={[
            { value: 'days', label: 'Dias' },
            { value: 'hours', label: 'Horas' },
          ]}
          value={view}
          onChange={(v) => setView(v as 'days' | 'hours')}
        />
      </div>

      {/* Defensive: the grid's natural height comfortably fits the 300px cap above,
          but this keeps a real dataset from ever silently pushing the panels below
          it out of view — it scrolls internally instead. The calendar grid sizes
          its week count to the width it's given, so nothing is clipped sideways. */}
      <div className="flex-1 min-h-0 scroll-y">
        {view === 'days' ? <CalendarHeatmap data={daily} /> : <HoursHeatmap data={hourly} />}
      </div>
    </Panel>
  );
}
