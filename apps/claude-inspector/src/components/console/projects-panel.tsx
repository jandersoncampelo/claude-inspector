import { useMemo, useState } from 'react';
import { Panel } from '../core/panel';
import { PanelHeader } from '../core/panel-header';
import { Pill } from '../core/pill';
import { FilterInput } from '../core/filter-input';
import { ProjectRow } from '../telemetry/project-row';
import { formatSize } from '../../lib/format-size';
import { formatTokens } from '../../lib/format-tokens';
import { formatRelativeTime } from '../../lib/format-relative-time';

export interface ConsoleProjectRow {
  rawName: string;
  name: string;
  accent: string;
  sessionCount: number;
  size: number;
  lastActivity: number;
  inputTokens: number;
  outputTokens: number;
  cost: number;
}

type SortKey = 'recent' | 'size' | 'sessions';

const SORTS: Array<{ key: SortKey; label: string }> = [
  { key: 'recent', label: 'Recente' },
  { key: 'size', label: 'Tamanho' },
  { key: 'sessions', label: 'Sessões' },
];

interface ProjectsPanelProps {
  projects: ConsoleProjectRow[];
  selectedRawName: string | null;
  onSelect: (rawName: string) => void;
}

export function ProjectsPanel({ projects, selectedRawName, onSelect }: ProjectsPanelProps) {
  const [sortBy, setSortBy] = useState<SortKey>('recent');
  const [filter, setFilter] = useState('');

  const sorted = useMemo(() => {
    let list = projects;
    if (filter) {
      const lower = filter.toLowerCase();
      list = list.filter((p) => p.name.toLowerCase().includes(lower));
    }
    return [...list].sort((a, b) => {
      if (sortBy === 'size') return b.size - a.size;
      if (sortBy === 'sessions') return b.sessionCount - a.sessionCount;
      return b.lastActivity - a.lastActivity;
    });
  }, [projects, sortBy, filter]);

  return (
    <Panel>
      <PanelHeader title="Projetos">
        <div className="flex gap-0.5">
          {SORTS.map((s) => (
            <Pill key={s.key} label={s.label} active={sortBy === s.key} onClick={() => setSortBy(s.key)} />
          ))}
        </div>
      </PanelHeader>

      <FilterInput value={filter} onChange={setFilter} placeholder="Filtrar projetos…" />

      <div className="flex-1 scroll-y min-h-0">
        {sorted.map((p) => (
          <ProjectRow
            key={p.rawName}
            name={p.name}
            accent={p.accent}
            cost={`$${p.cost.toFixed(4)}`}
            sessions={p.sessionCount}
            size={formatSize(p.size)}
            inputTokens={formatTokens(p.inputTokens)}
            outputTokens={formatTokens(p.outputTokens)}
            lastActivity={formatRelativeTime(p.lastActivity)}
            selected={selectedRawName === p.rawName}
            onClick={() => onSelect(p.rawName)}
          />
        ))}

        {sorted.length === 0 && (
          <p className="text-slate-500 text-xs text-center py-8">Nenhum projeto encontrado.</p>
        )}
      </div>
    </Panel>
  );
}
