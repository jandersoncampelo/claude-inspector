interface PeriodSelectorProps {
  value: number | undefined;
  onChange: (days: number | undefined) => void;
}

const OPTIONS: Array<{ label: string; days: number | undefined }> = [
  { label: '7d', days: 7 },
  { label: '30d', days: 30 },
  { label: '90d', days: 90 },
  { label: 'All', days: undefined },
];

export function PeriodSelector({ value, onChange }: PeriodSelectorProps) {
  return (
    <div className="flex gap-1">
      {OPTIONS.map((opt) => (
        <button
          key={opt.label}
          onClick={() => onChange(opt.days)}
          className={`px-3 py-1 rounded text-xs transition-colors ${
            value === opt.days
              ? 'bg-blue-600 text-white'
              : 'bg-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
