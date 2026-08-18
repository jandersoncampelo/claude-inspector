interface KpiStatProps {
  label: string;
  value: string | number;
  /** Metric color token (e.g. "var(--metric-input)") — must match the metric's locked meaning. */
  color?: string;
}

/** Header KPI: mono value over an uppercase mono label. */
export function KpiStat({ label, value, color = 'var(--metric-input)' }: KpiStatProps) {
  return (
    <div className="flex flex-col whitespace-nowrap">
      <span className="font-mono text-base font-semibold" style={{ color }}>
        {value}
      </span>
      <span className="font-mono text-[9.5px] tracking-wider uppercase text-slate-500">{label}</span>
    </div>
  );
}
