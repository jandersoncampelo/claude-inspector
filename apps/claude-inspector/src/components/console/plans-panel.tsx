import { Panel } from '../core/panel';
import { PanelHeader } from '../core/panel-header';
import { PlanListItem } from '../plans/plan-list-item';
import { formatRelativeTime } from '../../lib/format-relative-time';
import { PlanViewer } from '../plan-viewer';
import type { PlanInfo } from '../../types/ipc';

interface PlansPanelProps {
  plans: PlanInfo[];
  selectedFile: string | null;
  onSelect: (fileName: string) => void;
  content: string | null;
}

export function PlansPanel({ plans, selectedFile, onSelect, content }: PlansPanelProps) {
  return (
    <Panel grow minHeight="var(--plans-panel-min-h)">
      <PanelHeader title="Planos" meta={plans.length} />

      <div className="flex-1 scroll-y min-h-0">
        {plans.map((plan) => (
          <PlanListItem
            key={plan.fileName}
            displayName={plan.displayName}
            modifiedAt={formatRelativeTime(plan.modifiedAt)}
            selected={plan.fileName === selectedFile}
            onClick={() => onSelect(plan.fileName)}
          />
        ))}

        {plans.length === 0 && (
          <p className="text-slate-500 text-xs text-center py-8">Nenhum plano encontrado.</p>
        )}
      </div>

      {/* Height is content-driven, capped — not a fixed 150px. Held open at full
          height just to say "Selecione um plano", it left the list above it a
          ~4px slit: a scrollbar with no track. */}
      <div className="border-t border-slate-800 px-3.5 py-2.5 max-h-[var(--plan-preview-max-h)] scroll-y shrink-0">
        <PlanViewer content={content} />
      </div>
    </Panel>
  );
}
