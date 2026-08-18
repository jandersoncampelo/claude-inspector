interface RecentSessionRowProps {
  /** Formatted pt-BR date+time, e.g. "04 ago, 09:12". */
  startedAt: string;
  project: string;
  /** e.g. "38m". */
  duration: string;
  inputTokens: string;
  outputTokens: string;
  cost: string;
  onClick?: () => void;
  onRefresh?: () => void;
}

/** One row of the cross-project "Sessões recentes" list. */
export function RecentSessionRow({
  startedAt,
  project,
  duration,
  inputTokens,
  outputTokens,
  cost,
  onClick,
  onRefresh,
}: RecentSessionRowProps) {
  return (
    <div
      onClick={onClick}
      className="group grid grid-cols-[1.2fr_1.4fr_0.5fr_0.6fr_0.6fr_0.6fr_auto] gap-x-2 items-center py-2 border-b border-slate-800/60 cursor-pointer text-[11.5px] hover:bg-slate-800/40 transition-colors"
    >
      {/* The two text cells carry the shrinking for the whole row: `truncate`
          zeroes their automatic minimum size, so the numeric cells keep their
          natural width and the row never needs to overflow sideways. gap-x-2
          keeps the right-aligned numbers from running into each other. */}
      <div className="text-slate-300 truncate">{startedAt}</div>
      <div className="text-slate-500 truncate">{project}</div>
      <div className="text-right text-slate-400 font-mono">{duration}</div>
      <div className="text-right text-blue-400 font-mono">{inputTokens}</div>
      <div className="text-right text-green-400 font-mono">{outputTokens}</div>
      <div className="text-right text-amber-400 font-mono">{cost}</div>
      <div className="flex justify-end pl-1">
        {onRefresh && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onRefresh();
            }}
            title="Atualizar"
            className="w-5 h-5 flex items-center justify-center rounded text-slate-500 hover:text-slate-200 hover:bg-slate-700/60 transition-colors opacity-0 group-hover:opacity-100"
          >
            ↻
          </button>
        )}
      </div>
    </div>
  );
}
