interface ProjectRowProps {
  name: string;
  /** One of --accent-1…6, assigned by project index. */
  accent: string;
  /** Pre-formatted cost, 4 decimals. */
  cost: string;
  sessions: number;
  /** Pre-formatted disk size, e.g. "118.4 MB". */
  size: string;
  inputTokens: string;
  outputTokens: string;
  /** Relative time, e.g. "12m". */
  lastActivity: string;
  selected?: boolean;
  onClick?: () => void;
}

/** One project in the left column: name + cost, then a mono metric strip. */
export function ProjectRow({
  name,
  accent,
  cost,
  sessions,
  size,
  inputTokens,
  outputTokens,
  lastActivity,
  selected = false,
  onClick,
}: ProjectRowProps) {
  return (
    <div
      onClick={onClick}
      style={{ borderLeftColor: accent }}
      className={`px-3.5 py-2.5 border-b border-slate-800/60 border-l-[3px] cursor-pointer transition-colors ${
        selected ? 'bg-slate-800/60' : 'hover:bg-slate-800/40'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-100 truncate">{name}</span>
        <span className="font-mono text-[11px] text-amber-400 shrink-0">{cost}</span>
      </div>
      <div className="flex gap-3 mt-1 font-mono text-[10.5px] text-slate-500">
        <span>{sessions} sessões</span>
        <span>{size}</span>
        <span className="text-blue-400">{inputTokens}</span>
        <span className="text-green-400">{outputTokens}</span>
        <span className="ml-auto">{lastActivity}</span>
      </div>
    </div>
  );
}
