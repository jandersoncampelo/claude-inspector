import { Panel } from '../core/panel';
import { PanelHeader } from '../core/panel-header';
import { RecentSessionRow } from '../telemetry/recent-session-row';
import { formatTokens } from '../../lib/format-tokens';
import type { RecentSessionEntry } from '../../types/ipc';

function formatDate(ts?: string): string {
  if (!ts) return '--';
  return new Date(ts).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface RecentSessionsListProps {
  sessions: RecentSessionEntry[];
  onOpenChat: (projectRawName: string, sessionFile: string) => void;
  onRefresh?: () => void;
}

export function RecentSessionsList({ sessions, onOpenChat, onRefresh }: RecentSessionsListProps) {
  return (
    <Panel grow minHeight="var(--sessions-panel-min-h)">
      <PanelHeader title="Sessões recentes" meta="todos os projetos" />
      <div className="flex-1 scroll-y px-3.5 min-h-0">
        {sessions.map((s) => (
          <RecentSessionRow
            key={`${s.projectRawName}/${s.sessionFile}`}
            startedAt={formatDate(s.startedAt)}
            project={s.project}
            duration={`${s.durationMinutes}m`}
            inputTokens={formatTokens(s.inputTokens)}
            outputTokens={formatTokens(s.outputTokens)}
            cost={`$${s.costUSD.toFixed(4)}`}
            onClick={() => onOpenChat(s.projectRawName, s.sessionFile)}
            onRefresh={onRefresh}
          />
        ))}

        {sessions.length === 0 && (
          <p className="text-slate-500 text-xs text-center py-8">Nenhuma sessão encontrada.</p>
        )}
      </div>
    </Panel>
  );
}
