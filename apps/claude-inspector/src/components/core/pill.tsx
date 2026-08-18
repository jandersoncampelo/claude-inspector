interface PillProps {
  label: string;
  /** Trailing count, used by the Configuração tabs. */
  count?: number;
  active?: boolean;
  onClick?: () => void;
}

/** Small bordered pill used for sorts, filters and config tabs. Active state is a blue wash, never a solid fill. */
export function Pill({ label, count, active = false, onClick }: PillProps) {
  return (
    <button
      onClick={onClick}
      className={`h-[22px] px-2 rounded text-[10.5px] border border-slate-800 whitespace-nowrap transition-colors ${
        active ? 'bg-blue-900/40 text-blue-300' : 'bg-slate-950/60 text-slate-400 hover:text-slate-200'
      }`}
    >
      {label}
      {count != null && <span className="ml-1">{count}</span>}
    </button>
  );
}
