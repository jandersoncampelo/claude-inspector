interface PlanListItemProps {
  displayName: string;
  /** Relative time, e.g. "3h". */
  modifiedAt: string;
  selected?: boolean;
  onClick?: () => void;
}

/** Plan in the list: name + relative time, 2px left rail when selected. */
export function PlanListItem({ displayName, modifiedAt, selected = false, onClick }: PlanListItemProps) {
  return (
    <button
      onClick={onClick}
      style={{ borderLeftColor: selected ? 'var(--blue-500)' : 'transparent' }}
      className={`block w-full text-left px-3.5 py-2 border-b border-slate-800/60 border-l-2 transition-colors ${
        selected ? 'bg-slate-800/60 text-white' : 'text-slate-400 hover:bg-slate-800/40'
      }`}
    >
      <div className="text-[11.5px] font-medium truncate">{displayName}</div>
      <div className="text-[10px] text-slate-500 mt-0.5">{modifiedAt}</div>
    </button>
  );
}
