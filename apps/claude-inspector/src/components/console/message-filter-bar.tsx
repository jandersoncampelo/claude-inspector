import { MESSAGE_CATEGORIES } from '../../lib/message-category';
import type { MessageCategory } from '../../lib/message-category';

interface MessageFilterBarProps {
  total: number;
  active: Set<MessageCategory>;
  onToggle: (key: MessageCategory) => void;
}

export function MessageFilterBar({ total, active, onToggle }: MessageFilterBarProps) {
  return (
    <div className="flex items-center gap-1.5 flex-wrap mb-3">
      <span className="flex items-center gap-1 pr-2 mr-1 border-r border-slate-800 font-mono text-xs text-slate-500">
        <span>▽</span>
        {total}
      </span>
      {MESSAGE_CATEGORIES.map((c) => {
        const isActive = active.has(c.key);
        return (
          <button
            key={c.key}
            onClick={() => onToggle(c.key)}
            className={`flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border transition-colors ${
              isActive
                ? 'bg-blue-900/40 border-blue-800 text-blue-300'
                : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'
            }`}
          >
            <span>{c.icon}</span>
            {c.label}
          </button>
        );
      })}
    </div>
  );
}
