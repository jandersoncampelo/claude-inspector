import { Panel } from '../core/panel';
import { PanelHeader } from '../core/panel-header';
import { Pill } from '../core/pill';
import { ConfigRow } from '../config/config-row';
import type { SettingsData } from '../../types/ipc';

type Tab = 'settings' | 'hooks' | 'plugins' | 'skills' | 'agents';

interface ConfigPanelProps {
  data: SettingsData;
  activeTab: Tab;
  onTabChange: (tab: Tab) => void;
}

export function ConfigPanel({ data, activeTab, onTabChange }: ConfigPanelProps) {
  const tabs: Array<{ key: Tab; label: string; count: number }> = [
    { key: 'settings', label: 'Settings', count: data.permissions.length },
    { key: 'hooks', label: 'Hooks', count: data.hooks.length },
    { key: 'plugins', label: 'Plugins', count: data.plugins.length },
    { key: 'skills', label: 'Skills', count: data.skills.length },
    { key: 'agents', label: 'Agents', count: data.agents.length },
  ];

  // `grow` rather than a hard max-height: the panel splits the column's leftover
  // room with PlansPanel instead of claiming a fixed 300px, which is what let the
  // column overflow and grow a scrollbar of its own.
  return (
    <Panel grow minHeight="var(--config-panel-min-h)">
      <PanelHeader title="Configuração" />

      <div className="flex gap-0.5 flex-wrap px-3.5 py-2 border-b border-slate-800 shrink-0">
        {tabs.map((t) => (
          <Pill
            key={t.key}
            label={t.label}
            count={t.count}
            active={activeTab === t.key}
            onClick={() => onTabChange(t.key)}
          />
        ))}
      </div>

      <div className="flex-1 scroll-y px-3.5 min-h-0">
        {activeTab === 'settings' && (
          <>
            <ConfigRow
              label="permissions"
              description={`${data.permissions.length} regras de permissão (allow list)`}
              badge={{ text: 'Ativo', color: 'var(--state-active)' }}
              rawJson={data.permissions}
            />
            {Object.entries(data.raw)
              .filter(([key]) => key !== 'permissions' && key !== 'hooks')
              .map(([key, value]) => (
                <ConfigRow
                  key={key}
                  label={key}
                  description={
                    typeof value === 'object'
                      ? `${Object.keys(value as object).length} entradas`
                      : String(value)
                  }
                  badge={{ text: 'Config', color: 'var(--state-config)' }}
                  rawJson={value}
                />
              ))}
          </>
        )}

        {activeTab === 'hooks' &&
          data.hooks.map((hook, i) => (
            <ConfigRow
              key={i}
              label={hook.event}
              description={hook.command}
              badge={{ text: hook.event, color: 'var(--state-event)' }}
            />
          ))}

        {activeTab === 'plugins' &&
          data.plugins.map((plugin) => (
            <ConfigRow
              key={plugin.name}
              label={plugin.name}
              description={`Versão: ${plugin.version ?? 'unknown'}`}
              badge={{ text: 'Instalado', color: 'var(--state-active)' }}
            />
          ))}

        {activeTab === 'skills' &&
          data.skills.map((skill) => (
            <ConfigRow
              key={skill.name}
              label={skill.name}
              description={skill.description ?? skill.directory}
              badge={{ text: 'Skill', color: 'var(--state-skill)' }}
            />
          ))}

        {activeTab === 'agents' &&
          data.agents.map((agent) => (
            <ConfigRow
              key={agent.name}
              label={agent.name}
              description={agent.role}
              badge={{ text: 'Agent', color: 'var(--state-config)' }}
            />
          ))}
      </div>
    </Panel>
  );
}
