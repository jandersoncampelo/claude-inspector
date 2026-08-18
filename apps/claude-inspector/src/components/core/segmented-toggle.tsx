interface SegmentedToggleOption {
  value: string;
  label: string;
}

interface SegmentedToggleProps {
  options: SegmentedToggleOption[];
  value: string;
  onChange: (value: string) => void;
}

/** Two(+)-option toggle with a sliding thumb (e.g. Dias / Horas). */
export function SegmentedToggle({ options, value, onChange }: SegmentedToggleProps) {
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div className="relative flex bg-slate-800 rounded-md p-0.5">
      <div
        className="absolute top-0.5 bottom-0.5 rounded bg-slate-700 transition-transform duration-300"
        style={{
          width: `calc(${100 / options.length}% - 2px)`,
          transform: `translateX(${index * 100}%)`,
          transitionTimingFunction: 'cubic-bezier(0.4,0,0.2,1)',
        }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`relative z-10 px-3 py-1 text-xs rounded transition-colors ${
            o.value === value ? 'text-white' : 'text-slate-400'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
