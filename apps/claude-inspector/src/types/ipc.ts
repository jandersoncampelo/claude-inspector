// ---- Data shapes returned by IPC channels ----

export interface ProjectInfo {
  name: string;           // human-readable name (decoded from C--path)
  rawName: string;        // original directory name
  path: string;
  size: number;
  sessionCount: number;
  lastActivity: number;   // unix ms timestamp
  sessions: SessionInfo[];
}

export interface SessionInfo {
  sessionId: string;
  pid?: number;
  startedAt?: number;
  cwd?: string;
  taskCount: number;
}

export type MessageType = 'user' | 'assistant' | 'system' | 'thinking' | 'tool_call' | 'tool_result';

export interface SessionMessage {
  type: MessageType;
  timestamp: string;
  content: string;
  toolName?: string;
  toolInput?: unknown;
  toolResult?: unknown;
  usage?: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
  };
  costUSD?: number;
}

export interface SubagentInfo {
  id: string;
  agentType: string;
  description: string;
  sessionFile: string;
  inputTokens: number;
  outputTokens: number;
  costUSD: number;
  messageCount: number;
  durationMinutes: number;
  startedAt?: string;
}

export interface SessionSummary {
  sessionFile: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUSD: number;
  estimatedCostUSD: number;
  model?: string;
  durationMinutes: number;
  messageCount: number;
  hasPlan: boolean;
  subagents: SubagentInfo[];
  startedAt?: string;
  endedAt?: string;
}

/** A session summary tagged with the project it belongs to, for cross-project lists. */
export interface RecentSessionEntry extends SessionSummary {
  project: string; // decoded display name, matches TokenByProject.project
  projectRawName: string; // encoded project directory name — reliable join key
  projectPath: string;
}

export interface SessionDetail {
  sessionId: string;
  projectName: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUSD: number;
  durationMinutes: number;
  messageCount: number;
  model?: string;
  hasPlan: boolean;
  startedAt?: number;
  messages: SessionMessage[];
}

export interface TokenAnalyticsTotals {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUSD: number;
  estimatedCostUSD: number;
  sessions: number;
  messages: number;
}

export interface TokenDailyEntry {
  date: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  costUSD: number;
  estimatedCostUSD: number;
  sessions: number;
}

export interface TokenByProject {
  project: string;
  inputTokens: number;
  outputTokens: number;
  costUSD: number;
  estimatedCostUSD: number;
  sessions: number;
}

export interface HourlyEntry {
  date: string;
  hour: number;
  costUSD: number;
  estimatedCostUSD: number;
  sessions: number;
}

export interface TokenAnalytics {
  totals: TokenAnalyticsTotals;
  daily: TokenDailyEntry[];
  byProject: TokenByProject[];
  hourly: HourlyEntry[];
}

export interface StatsData {
  totalProjects: number;
  totalCommands: number;
  totalSessions: number;
  totalPlans: number;
  dailyActivity: DailyActivity[];
}

export interface DailyActivity {
  date: string;           // YYYY-MM-DD
  messageCount: number;
  sessionCount: number;
  toolCallCount: number;
}

export interface SettingsData {
  raw: Record<string, unknown>;
  permissions: string[];
  hooks: HookInfo[];
  plugins: PluginInfo[];
  skills: SkillInfo[];
  agents: AgentInfo[];
}

export interface HookInfo {
  event: string;
  file: string;
  command: string;
}

export interface PluginInfo {
  name: string;
  version?: string;
  size: number;
}

export interface SkillInfo {
  name: string;
  directory: string;
  description?: string;
}

export interface AgentInfo {
  name: string;
  file: string;
  role: string;
}

export interface PlanInfo {
  fileName: string;      // noble-wandering-rose.md
  displayName: string;   // Noble Wandering Rose
  modifiedAt: number;    // unix ms
  sizeBytes: number;
}

export interface PlanContent {
  content: string;
}

export interface SearchResult {
  type: 'session' | 'plan' | 'project';
  title: string;
  snippet: string;
  matchCount: number;
  projectRawName?: string;
  sessionFile?: string;
  planFile?: string;
  timestamp: number;
}

// ---- IPC channel map (request -> response) ----

export interface IpcChannelMap {
  'get-projects': ProjectInfo[];
  'get-stats': StatsData;
  'get-settings': SettingsData;
  'get-session-detail': SessionDetail;
  'get-project-sessions': SessionSummary[];
  'get-token-analytics': TokenAnalytics;
  'get-recent-sessions': RecentSessionEntry[];
  'get-plans': PlanInfo[];
  'get-plan-content': PlanContent | null;
  'get-claude-dir': { path: string };
  'search': SearchResult[];
}

// ---- window.api — the data-fetching surface the UI talks to ----

export interface InspectorApi {
  invoke<K extends keyof IpcChannelMap>(channel: K, args?: unknown): Promise<IpcChannelMap[K]>;
}

declare global {
  interface Window {
    api: InspectorApi;
  }
}
