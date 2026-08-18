import { KpiStat } from '../core/kpi-stat';
import { SearchField } from '../core/search-field';
import { PeriodSelector } from '../period-selector';

export interface ConsoleKpi {
  label: string;
  value: string;
  /** Raw CSS color value, e.g. "var(--metric-input)" — must match the metric's locked meaning. */
  color: string;
}

interface ConsoleHeaderProps {
  kpis: ConsoleKpi[];
  days: number | undefined;
  onDaysChange: (days: number | undefined) => void;
  onSearchClick: () => void;
  claudeDir?: string;
}

export function ConsoleHeader({ kpis, days, onDaysChange, onSearchClick, claudeDir }: ConsoleHeaderProps) {
  return (
    <header className="h-14 shrink-0 border-b border-slate-800 bg-slate-950 flex items-center gap-3.5 px-4">
      <div className="flex items-center gap-2">
        <div className="w-5 h-5 rounded bg-gradient-to-br from-cyan-400 to-blue-500" />
        <span className="text-[13px] font-semibold text-white">Inspector</span>
      </div>

      <div className="w-px h-6 bg-slate-800" />

      {claudeDir && (
        <span
          className="font-mono text-[10.5px] text-slate-500 truncate max-w-[260px]"
          title={claudeDir}
        >
          {claudeDir}
        </span>
      )}

      <div className="w-px h-6 bg-slate-800" />

      <div className="flex flex-1 min-w-0 gap-5 overflow-x-auto">
        {kpis.map((k) => (
          <KpiStat key={k.label} label={k.label} value={k.value} color={k.color} />
        ))}
      </div>

      <SearchField onClick={onSearchClick} />

      <PeriodSelector value={days} onChange={onDaysChange} />
    </header>
  );
}
