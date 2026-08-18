import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useIpc } from '../hooks/use-ipc';
import { ConsoleHeader } from '../components/console/console-header';
import { ProjectsPanel } from '../components/console/projects-panel';
import type { ConsoleProjectRow } from '../components/console/projects-panel';
import { RecentSessionsList } from '../components/console/recent-sessions-list';
import { PlansPanel } from '../components/console/plans-panel';
import { ConfigPanel } from '../components/console/config-panel';
import { SessionDrawer } from '../components/console/session-drawer';
import { SearchPalette } from '../components/search/search-palette';
import { Panel } from '../components/core/panel';
import { HeatmapCard } from '../components/heatmap-card';
import { TokenLineChart } from '../components/token-line-chart';
import { TokenDonutChart } from '../components/token-donut-chart';
import type { TokenAnalytics, StatsData, SettingsData } from '../types/ipc';

const ACCENTS = [
  'var(--accent-1)',
  'var(--accent-2)',
  'var(--accent-3)',
  'var(--accent-4)',
  'var(--accent-5)',
  'var(--accent-6)',
];

export function ConsolePage() {
  const [days, setDays] = useState<number | undefined>(30);
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const [configTab, setConfigTab] = useState<
    'settings' | 'hooks' | 'plugins' | 'skills' | 'agents'
  >('settings');
  const [searchParams, setSearchParams] = useSearchParams();

  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const projectRawName = searchParams.get('project');
  const sessionFile = searchParams.get('session');

  const { data: analyticsData, loading: analyticsLoading } = useIpc(
    'get-token-analytics',
    days != null ? { days } : undefined
  );
  const { data: headerAnalyticsData } = useIpc('get-token-analytics', undefined);
  const { data: claudeDirData } = useIpc('get-claude-dir');
  const { data: projectsData } = useIpc('get-projects');
  const { data: statsData } = useIpc('get-stats');
  const {
    data: recentSessionsData,
    loading: recentLoading,
    refetch: refetchRecentSessions,
  } = useIpc('get-recent-sessions', { limit: 30, days });
  const { data: plansData } = useIpc('get-plans');
  const { data: settingsData } = useIpc('get-settings');
  const { data: planContentData } = useIpc(
    'get-plan-content',
    selectedPlan ? { planFile: selectedPlan } : undefined,
    { skip: !selectedPlan }
  );

  const analytics = analyticsData as TokenAnalytics | null;
  const headerAnalytics = headerAnalyticsData as TokenAnalytics | null;
  const projects = projectsData ?? [];
  const stats = statsData as StatsData | null;
  const recentSessions = recentSessionsData ?? [];
  const plans = plansData ?? [];
  const settings = settingsData as SettingsData | null;

  const panelsLoading = analyticsLoading || recentLoading;

  const projectRows: ConsoleProjectRow[] = useMemo(() => {
    const byProject = new Map((analytics?.byProject ?? []).map((p) => [p.project, p]));
    return projects.map((p, i) => {
      const tokens = byProject.get(p.name);
      return {
        rawName: p.rawName,
        name: p.name,
        accent: ACCENTS[i % ACCENTS.length],
        sessionCount: p.sessionCount,
        size: p.size,
        lastActivity: p.lastActivity,
        inputTokens: tokens?.inputTokens ?? 0,
        outputTokens: tokens?.outputTokens ?? 0,
        cost: (tokens?.costUSD ?? 0) + (tokens?.estimatedCostUSD ?? 0),
      };
    });
  }, [projects, analytics]);

  const totals = analytics?.totals;
  const headerTotals = headerAnalytics?.totals;
  const avgTokensPerSession =
    headerTotals && headerTotals.sessions > 0
      ? Math.round((headerTotals.inputTokens + headerTotals.outputTokens) / headerTotals.sessions)
      : 0;

  const kpis = [
    {
      label: 'Tokens',
      value: headerTotals ? (headerTotals.inputTokens + headerTotals.outputTokens).toLocaleString() : '--',
      color: 'var(--metric-input)',
    },
    {
      label: 'Custo',
      value: headerTotals ? `$${(headerTotals.costUSD + headerTotals.estimatedCostUSD).toFixed(2)}` : '--',
      color: 'var(--metric-cost)',
    },
    {
      label: 'Sessões',
      value: headerTotals ? String(headerTotals.sessions) : '--',
      color: 'var(--metric-sessions)',
    },
    {
      label: 'Média/sessão',
      value: avgTokensPerSession.toLocaleString(),
      color: 'var(--metric-output)',
    },
    {
      label: 'Projetos',
      value: stats ? String(stats.totalProjects) : '--',
      color: 'var(--metric-projects)',
    },
    { label: 'Planos', value: String(plans.length), color: 'var(--metric-plans)' },
  ];

  const openProject = (rawName: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('project', rawName);
      next.delete('session');
      return next;
    });
  };

  const openSession = (rawName: string, session: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('project', rawName);
      next.set('session', session);
      return next;
    });
  };

  const closeDrawer = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('project');
      next.delete('session');
      return next;
    });
  };

  const backToSessions = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('session');
      return next;
    });
  };

  const drawerProject = projects.find((p) => p.rawName === projectRawName);

  // The shell deliberately uses bare overflow utilities rather than `scroll-y`:
  // that utility's stable gutter would reserve 8px at the window edge
  // permanently, and at normal heights the shell never scrolls at all.
  return (
    <div className="relative w-full h-screen bg-slate-950 text-slate-200 flex flex-col overflow-y-auto overflow-x-hidden">
      <ConsoleHeader
        kpis={kpis}
        days={days}
        onDaysChange={setDays}
        onSearchClick={() => setSearchOpen(true)}
        claudeDir={claudeDirData?.path}
      />

      {/* The grid refuses to compress past --console-min-h; below that the shell
          above scrolls instead. That's the safety net for short viewports, and it
          costs a single bar at the window edge rather than one per column. */}
      <div className="relative flex-1 grid grid-cols-[420px_1fr_380px] gap-2.5 p-2.5 overflow-hidden min-h-[var(--console-min-h)]">
        {panelsLoading && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1px]">
            <div className="flex items-center gap-2 text-slate-300 text-sm">
              <span className="inline-block w-4 h-4 border-2 border-slate-600 border-t-slate-200 rounded-full animate-spin" />
              Atualizando…
            </div>
          </div>
        )}
        <ProjectsPanel
          projects={projectRows}
          selectedRawName={projectRawName}
          onSelect={openProject}
        />

        {/* Columns don't scroll — their panels do. A column-level `overflow-y-auto`
            put an outer bar right next to whichever inner panel was already
            scrolling, two bars 20px apart down the same edge. Every panel here
            either hugs its content or caps itself, so the column always fits;
            below `--console-min-h` the shell takes over scrolling instead. */}
        <div className="flex flex-col gap-2.5 min-h-0 min-w-0 overflow-hidden">
          {/* Grows instead of reserving a fixed 226px. Together with a flexible
              HeatmapCard below it the column now fits a 623px viewport without
              either clipping content or falling back to a scrollbar. */}
          <Panel padded grow minHeight="var(--chart-panel-min-h)">
            <h2 className="text-[12.5px] font-semibold text-white mb-2 shrink-0">
              Consumo de tokens
            </h2>
            <div className="flex-1 min-h-0">
              <TokenLineChart data={analytics?.daily ?? []} height="100%" />
            </div>
          </Panel>

          <HeatmapCard daily={analytics?.daily ?? []} hourly={analytics?.hourly ?? []} />

          <RecentSessionsList
            sessions={recentSessions}
            onOpenChat={openSession}
            onRefresh={refetchRecentSessions}
          />
        </div>

        <div className="flex flex-col gap-2.5 min-h-0 overflow-hidden">
          <Panel padded className="shrink-0">
            <h2 className="text-[12.5px] font-semibold text-white mb-2">Composição</h2>
            {totals && <TokenDonutChart totals={totals} size={120} />}
          </Panel>

          <PlansPanel
            plans={plans}
            selectedFile={selectedPlan}
            onSelect={setSelectedPlan}
            content={selectedPlan ? (planContentData?.content ?? null) : null}
          />

          {settings && (
            <ConfigPanel data={settings} activeTab={configTab} onTabChange={setConfigTab} />
          )}
        </div>
      </div>

      {projectRawName && (
        <SessionDrawer
          project={drawerProject}
          sessionFile={sessionFile}
          onClose={closeDrawer}
          onOpenSession={(file) => openSession(projectRawName, file)}
          onBackToSessions={backToSessions}
        />
      )}

      <SearchPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectSession={openSession}
        onSelectProject={openProject}
        onSelectPlan={setSelectedPlan}
      />
    </div>
  );
}
