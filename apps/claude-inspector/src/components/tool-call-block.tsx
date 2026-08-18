import { useState } from 'react';

interface ToolCallBlockProps {
  type: 'tool_call' | 'tool_result';
  toolName?: string;
  content: unknown;
}

export function ToolCallBlock({ type, toolName, content }: ToolCallBlockProps) {
  const [expanded, setExpanded] = useState(false);

  const label =
    type === 'tool_call'
      ? `Tool Call: ${toolName ?? 'unknown'}`
      : `Tool Result: ${toolName ?? ''}`;

  const formatted =
    typeof content === 'string'
      ? content
      : JSON.stringify(content, null, 2);

  const preview =
    formatted.length > 120 ? formatted.slice(0, 120) + '...' : formatted;

  return (
    <div className="my-1 rounded border border-slate-700 bg-slate-900/50 text-xs">
      <button
        className="w-full flex items-center justify-between px-3 py-1.5 text-left hover:bg-slate-800/50 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <span className={type === 'tool_call' ? 'text-cyan-400' : 'text-teal-400'}>
          {expanded ? '▼' : '▶'} {label}
        </span>
        {!expanded && (
          <span className="text-slate-600 truncate ml-2 max-w-[400px]">
            {preview}
          </span>
        )}
      </button>
      {expanded && (
        <pre className="px-3 py-2 border-t border-slate-700 overflow-x-auto text-slate-400 whitespace-pre-wrap break-words max-h-96 overflow-y-auto">
          {formatted}
        </pre>
      )}
    </div>
  );
}
