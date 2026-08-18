import { useState } from 'react';
import { Badge } from '../core/badge';

interface ConfigRowProps {
  /** Raw config key or entity name — shown verbatim, never prettified. */
  label: string;
  description: string;
  badge?: { text: string; color: string };
  /** When present the row expands to show pretty-printed JSON. */
  rawJson?: unknown;
}

/** Config entry with a badge and an optional expandable raw-JSON drawer. */
export function ConfigRow({ label, description, badge, rawJson }: ConfigRowProps) {
  const [expanded, setExpanded] = useState(false);
  const expandable = rawJson !== undefined;

  return (
    <div className="border-b border-slate-800 py-3">
      <div
        className="flex items-center justify-between gap-2"
        style={{ cursor: expandable ? 'pointer' : 'default' }}
        onClick={() => expandable && setExpanded(!expanded)}
      >
        <div className="min-w-0">
          <span className="text-sm text-white font-medium">{label}</span>
          <p className="mt-0.5 text-xs text-slate-500 overflow-hidden text-ellipsis whitespace-nowrap">
            {description}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {badge && <Badge text={badge.text} color={badge.color} />}
          {expandable && <span className="text-xs text-slate-600">{expanded ? '▲' : '▼'}</span>}
        </div>
      </div>
      {expanded && expandable && (
        <pre className="mt-2 p-3 bg-slate-950 rounded text-xs text-slate-400 overflow-auto max-h-48 font-mono">
          {JSON.stringify(rawJson, null, 2)}
        </pre>
      )}
    </div>
  );
}
