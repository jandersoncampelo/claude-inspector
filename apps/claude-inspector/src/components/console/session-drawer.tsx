import { useEffect, useState } from 'react';
import { useIpc } from '../../hooks/use-ipc';
import { Drawer } from '../overlay/drawer';
import { StatCard } from '../core/stat-card';
import { SessionTable } from '../session-table';
import type { SessionRow } from '../session-table';
import { ChatMessage } from '../chat-message';
import { MessageFilterBar } from './message-filter-bar';
import { ALL_MESSAGE_CATEGORIES, categorize } from '../../lib/message-category';
import type { MessageCategory } from '../../lib/message-category';
import type { ProjectInfo, SessionDetail, SessionSummary } from '../../types/ipc';

interface SessionDrawerProps {
  project: ProjectInfo | undefined;
  sessionFile: string | null;
  onClose: () => void;
  onOpenSession: (sessionFile: string) => void;
  onBackToSessions: () => void;
}

export function SessionDrawer({
  project,
  sessionFile,
  onClose,
  onOpenSession,
  onBackToSessions,
}: SessionDrawerProps) {
  const { data: sessionSummaries, loading: sessionsLoading } = useIpc(
    'get-project-sessions',
    project?.path ? { projectPath: project.path } : undefined,
    { skip: !project }
  );

  const { data: detailData, loading: detailLoading } = useIpc(
    'get-session-detail',
    project?.path && sessionFile ? { projectPath: project.path, sessionFile } : undefined,
    { skip: !project || !sessionFile }
  );

  const summaries = sessionSummaries ?? [];
  const detail = (sessionFile ? detailData : null) as SessionDetail | null;

  const [activeCategories, setActiveCategories] = useState<Set<MessageCategory>>(
    () => new Set(ALL_MESSAGE_CATEGORIES)
  );
  // Reset the filter whenever a different session is opened, so a selection
  // made on one transcript doesn't silently hide content on the next.
  useEffect(() => {
    setActiveCategories(new Set(ALL_MESSAGE_CATEGORIES));
  }, [sessionFile]);

  const toggleCategory = (key: MessageCategory) => {
    setActiveCategories((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const filteredMessages = (detail?.messages ?? []).filter((m) =>
    activeCategories.has(categorize(m))
  );

  const totalInput = summaries.reduce((s, r) => s + r.inputTokens, 0);
  const totalOutput = summaries.reduce((s, r) => s + r.outputTokens, 0);
  const totalCost = summaries.reduce((s, r) => s + r.costUSD + r.estimatedCostUSD, 0);

  const sessionRows: SessionRow[] = summaries.map((s: SessionSummary) => ({
    sessionFile: s.sessionFile,
    startedAt: s.startedAt,
    durationMinutes: s.durationMinutes,
    messageCount: s.messageCount,
    inputTokens: s.inputTokens,
    outputTokens: s.outputTokens,
    cacheReadTokens: s.cacheReadTokens,
    costUSD: s.costUSD,
    hasPlan: s.hasPlan,
    subagents: s.subagents ?? [],
  }));

  const sessionLabel = detail?.startedAt
    ? new Date(detail.startedAt).toLocaleString()
    : (sessionFile ?? '');

  const crumbs = sessionFile
    ? [{ label: project?.name ?? '', onClick: onBackToSessions }, { label: sessionLabel }]
    : [{ label: 'Projetos', onClick: onClose }, { label: project?.name ?? '' }];

  return (
    <Drawer open={project != null} crumbs={crumbs} onClose={onClose}>
      {!sessionFile ? (
        <>
          <div className="grid grid-cols-4 gap-2.5 mb-3.5">
            <StatCard label="Sessões" value={summaries.length} color="var(--blue-500)" />
            <StatCard
              label="Tokens"
              value={(totalInput + totalOutput).toLocaleString()}
              color="var(--violet-500)"
            />
            <StatCard label="Custo" value={`$${totalCost.toFixed(4)}`} color="var(--amber-500)" />
            <StatCard
              label="Última"
              value={project?.lastActivity ? new Date(project.lastActivity).toLocaleDateString() : '--'}
              color="var(--green-500)"
            />
          </div>

          {sessionsLoading ? (
            <p className="text-slate-400 text-sm">Carregando sessões…</p>
          ) : sessionRows.length > 0 ? (
            <SessionTable sessions={sessionRows} onSessionClick={onOpenSession} />
          ) : (
            <p className="text-slate-500 text-sm">Nenhuma sessão encontrada.</p>
          )}
        </>
      ) : detailLoading || !detail ? (
        <p className="text-slate-400 text-sm">Carregando conversa…</p>
      ) : (
        <>
          <div className="grid grid-cols-5 gap-2 mb-3.5">
            <StatCard label="Mensagens" value={detail.messageCount} color="var(--blue-500)" />
            <StatCard
              label="Input"
              value={detail.inputTokens.toLocaleString()}
              color="var(--metric-input)"
            />
            <StatCard
              label="Output"
              value={detail.outputTokens.toLocaleString()}
              color="var(--metric-output)"
            />
            <StatCard
              label="Cache"
              value={detail.cacheReadTokens.toLocaleString()}
              color="var(--slate-400)"
            />
            <StatCard
              label="Custo"
              value={`$${detail.costUSD.toFixed(4)}`}
              color="var(--metric-cost)"
            />
          </div>

          <MessageFilterBar
            total={detail.messages.length}
            active={activeCategories}
            onToggle={toggleCategory}
          />

          <div className="space-y-1">
            {filteredMessages.map((msg, i) => (
              <ChatMessage key={i} message={msg} />
            ))}
          </div>

          {detail.messages.length === 0 ? (
            <p className="text-slate-500 text-sm text-center py-8">Nenhuma mensagem nesta sessão.</p>
          ) : (
            filteredMessages.length === 0 && (
              <p className="text-slate-500 text-sm text-center py-8">
                Nenhuma mensagem corresponde aos filtros selecionados.
              </p>
            )
          )}
        </>
      )}
    </Drawer>
  );
}
