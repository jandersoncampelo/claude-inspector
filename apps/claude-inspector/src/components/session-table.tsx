import { useState, useMemo, Fragment } from 'react';
import type { SubagentInfo } from '../types/ipc';

interface SessionRow {
  sessionFile: string;
  startedAt?: string;
  durationMinutes: number;
  messageCount: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  costUSD: number;
  hasPlan: boolean;
  subagents: SubagentInfo[];
}

type SortKey = keyof Pick<
  SessionRow,
  'startedAt' | 'durationMinutes' | 'messageCount' | 'inputTokens' | 'outputTokens' | 'costUSD'
>;

interface SessionTableProps {
  sessions: SessionRow[];
  onSessionClick: (sessionFile: string) => void;
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatDate(ts?: string): string {
  if (!ts) return '--';
  const d = new Date(ts);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export type { SessionRow };

export function SessionTable({ sessions, onSessionClick }: SessionTableProps) {
  const [sortBy, setSortBy] = useState<SortKey>('startedAt');
  const [sortDesc, setSortDesc] = useState(true);
  const [expandedSession, setExpandedSession] = useState<string | null>(null);

  const sorted = useMemo(() => {
    return [...sessions].sort((a, b) => {
      let aVal: number | string = a[sortBy] ?? '';
      let bVal: number | string = b[sortBy] ?? '';
      if (typeof aVal === 'string') {
        return sortDesc
          ? String(bVal).localeCompare(String(aVal))
          : String(aVal).localeCompare(String(bVal));
      }
      aVal = Number(aVal);
      bVal = Number(bVal);
      return sortDesc ? bVal - aVal : aVal - bVal;
    });
  }, [sessions, sortBy, sortDesc]);

  const handleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortDesc(!sortDesc);
    } else {
      setSortBy(key);
      setSortDesc(true);
    }
  };

  const SortHeader = ({ label, col }: { label: string; col: SortKey }) => (
    <th
      className="px-3 py-2 text-left text-xs font-medium text-slate-400 cursor-pointer hover:text-white transition-colors"
      onClick={() => handleSort(col)}
    >
      {label} {sortBy === col ? (sortDesc ? '↓' : '↑') : ''}
    </th>
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-slate-800">
          <tr>
            <SortHeader label="Started" col="startedAt" />
            <SortHeader label="Duration" col="durationMinutes" />
            <SortHeader label="Messages" col="messageCount" />
            <SortHeader label="Input" col="inputTokens" />
            <SortHeader label="Output" col="outputTokens" />
            <th className="px-3 py-2 text-left text-xs font-medium text-slate-400">
              Cache
            </th>
            <SortHeader label="Cost" col="costUSD" />
            <th className="px-3 py-2 text-left text-xs font-medium text-slate-400">
              Tags
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((session) => (
            <Fragment key={session.sessionFile}>
              <tr
                className="border-b border-slate-800/50 hover:bg-slate-800/50 cursor-pointer transition-colors"
                onClick={() => onSessionClick(session.sessionFile)}
              >
                <td className="px-3 py-2.5 text-slate-300">
                  {formatDate(session.startedAt)}
                </td>
                <td className="px-3 py-2.5 text-slate-400">
                  {session.durationMinutes}m
                </td>
                <td className="px-3 py-2.5 text-slate-400">
                  {session.messageCount}
                </td>
                <td className="px-3 py-2.5 text-blue-400 font-mono">
                  {formatTokens(session.inputTokens)}
                </td>
                <td className="px-3 py-2.5 text-green-400 font-mono">
                  {formatTokens(session.outputTokens)}
                </td>
                <td className="px-3 py-2.5 text-slate-500 font-mono">
                  {formatTokens(session.cacheReadTokens)}
                </td>
                <td className="px-3 py-2.5 text-amber-400 font-mono">
                  ${session.costUSD.toFixed(4)}
                </td>
                <td className="px-3 py-2.5 flex gap-1 items-center">
                  {session.hasPlan && (
                    <span className="px-1.5 py-0.5 bg-violet-900/50 text-violet-300 text-xs rounded">
                      Plan
                    </span>
                  )}
                  {session.subagents.length > 0 && (
                    <button
                      className="px-1.5 py-0.5 bg-cyan-900/50 text-cyan-300 text-xs rounded hover:bg-cyan-800/50 transition-colors"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedSession(
                          expandedSession === session.sessionFile ? null : session.sessionFile
                        );
                      }}
                    >
                      {session.subagents.length} agent{session.subagents.length > 1 ? 's' : ''}
                      {expandedSession === session.sessionFile ? ' ▲' : ' ▼'}
                    </button>
                  )}
                </td>
              </tr>
              {expandedSession === session.sessionFile &&
                session.subagents.map((sub) => (
                  <tr
                    key={sub.id}
                    className="border-b border-slate-800/50 bg-slate-900/30 hover:bg-slate-800/30 cursor-pointer transition-colors"
                    onClick={() => onSessionClick(sub.sessionFile)}
                  >
                    <td className="px-3 py-2 pl-8 text-slate-400 text-xs">
                      {formatDate(sub.startedAt)}
                    </td>
                    <td className="px-3 py-2 text-slate-500 text-xs">
                      {sub.durationMinutes}m
                    </td>
                    <td className="px-3 py-2 text-slate-500 text-xs">
                      {sub.messageCount}
                    </td>
                    <td className="px-3 py-2 text-blue-400/70 font-mono text-xs">
                      {formatTokens(sub.inputTokens)}
                    </td>
                    <td className="px-3 py-2 text-green-400/70 font-mono text-xs">
                      {formatTokens(sub.outputTokens)}
                    </td>
                    <td className="px-3 py-2 text-slate-600 font-mono text-xs">
                      --
                    </td>
                    <td className="px-3 py-2 text-amber-400/70 font-mono text-xs">
                      ${sub.costUSD.toFixed(4)}
                    </td>
                    <td className="px-3 py-2">
                      <span className="px-1.5 py-0.5 bg-cyan-900/30 text-cyan-400 text-[10px] rounded">
                        {sub.agentType}
                      </span>
                      {sub.description && (
                        <span className="ml-1 text-[10px] text-slate-500 truncate max-w-[150px] inline-block align-bottom">
                          {sub.description}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
