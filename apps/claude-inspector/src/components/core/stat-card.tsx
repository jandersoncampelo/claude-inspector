interface StatCardProps {
  label: string;
  value: string | number;
  /** Metric color token, e.g. "var(--blue-500)". */
  color?: string;
  /** Italic qualifier, e.g. "estimado". */
  subtitle?: string;
}

/** Centered stat tile used inside the drawer, above tables and transcripts. */
export function StatCard({ label, value, color = 'var(--blue-500)', subtitle }: StatCardProps) {
  return (
    <div className="bg-slate-900 rounded-lg p-4 text-center">
      <div className="text-2xl font-bold" style={{ color }}>
        {value}
      </div>
      {subtitle && <div className="text-xs text-slate-500 italic mt-0.5">{subtitle}</div>}
      <div className="text-xs text-slate-500 mt-1">{label}</div>
    </div>
  );
}
