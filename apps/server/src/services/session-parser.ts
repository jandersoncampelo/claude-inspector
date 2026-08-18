import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { createReadStream } from 'node:fs';
import { calculateCost } from './pricing-catalog.js';

export interface ParsedMessage {
  type: 'user' | 'assistant' | 'system' | 'thinking' | 'tool_call' | 'tool_result';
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
  isSubagent?: boolean;
  agentType?: string;
  agentDescription?: string;
  parentSessionId?: string;
  subagents: SubagentInfo[];
  startedAt?: string;
  endedAt?: string;
  /** The session's actual working directory, when found in its JSONL — a far more
   *  reliable project display name than decoding the encoded directory name. */
  cwd?: string;
}

/** A session summary tagged with the project it belongs to, for cross-project lists. */
export interface RecentSessionEntry extends SessionSummary {
  project: string; // decoded display name, matches AnalyticsResult.byProject[].project
  projectRawName: string; // encoded project directory name — reliable join key
  projectPath: string;
}

export interface AnalyticsTotals {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUSD: number;
  estimatedCostUSD: number;
  sessions: number;
  messages: number;
}

export interface DailyEntry {
  date: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  costUSD: number;
  estimatedCostUSD: number;
  sessions: number;
}

export interface ProjectEntry {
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

export interface AnalyticsResult {
  totals: AnalyticsTotals;
  daily: DailyEntry[];
  byProject: ProjectEntry[];
  hourly: HourlyEntry[];
}

export class SessionParserService {
  private claudeDir: string;

  constructor(claudeDir: string) {
    this.claudeDir = claudeDir;
  }

  /**
   * Parse a single session's JSONL files and return all messages with full detail.
   * projectPath is the project directory, sessionId is the session subdirectory name.
   * Finds and concatenates all .jsonl files within that session subdirectory.
   */
  async getSessionDetail(
    projectPath: string,
    sessionId: string
  ): Promise<{
    messages: ParsedMessage[];
    summary: SessionSummary;
  }> {
    // sessionId can be:
    //   "uuid" -> project dir/{uuid}.jsonl (main session)
    //   "uuid/subagents/agent-xxx" -> project dir/{uuid}/subagents/agent-xxx.jsonl (subagent)
    const filePath = sessionId.includes('/')
      ? path.join(projectPath, `${sessionId}.jsonl`)
      : path.join(projectPath, `${sessionId}.jsonl`);

    const allLines = await this.readJsonlLines(filePath);

    // Sort by timestamp
    allLines.sort((a, b) => {
      const tsA = a.timestamp ?? '';
      const tsB = b.timestamp ?? '';
      return tsA.localeCompare(tsB);
    });

    const messages: ParsedMessage[] = [];
    let inputTokens = 0;
    let outputTokens = 0;
    let cacheReadTokens = 0;
    let cacheWriteTokens = 0;
    let costUSD = 0;
    let firstTs: string | undefined;
    let lastTs: string | undefined;
    let hasPlan = false;
    let model: string | undefined;
    // See summarizeSession — a turn's usage/cost repeats on every JSONL line
    // that belongs to it; only the totals are deduped, each bubble still shows
    // its own line's reported usage.
    const seenMessageIds = new Set<string>();
    const toolNameById = new Map<string, string>();

    for (const entry of allLines) {
      const timestamp = entry.timestamp ?? '';

      if (timestamp) {
        if (!firstTs || timestamp < firstTs) firstTs = timestamp;
        if (!lastTs || timestamp > lastTs) lastTs = timestamp;
      }

      const dedupKey = this.dedupKey(entry);
      const isDup = dedupKey != null && seenMessageIds.has(dedupKey);
      if (dedupKey != null) seenMessageIds.add(dedupKey);

      // Extract cost
      if (!isDup && typeof entry.costUSD === 'number') {
        costUSD += entry.costUSD;
      }

      // Extract usage from message
      const usage = entry.message?.usage;
      let msgUsage: ParsedMessage['usage'] | undefined;
      if (usage) {
        const inp = usage.input_tokens ?? 0;
        const out = usage.output_tokens ?? 0;
        const cacheRead = usage.cache_read_input_tokens ?? 0;
        const cacheWrite = usage.cache_creation_input_tokens ?? 0;
        if (!isDup) {
          inputTokens += inp;
          outputTokens += out;
          cacheReadTokens += cacheRead;
          cacheWriteTokens += cacheWrite;
        }
        msgUsage = {
          inputTokens: inp,
          outputTokens: out,
          cacheReadTokens: cacheRead,
          cacheWriteTokens: cacheWrite,
        };
      }

      // Classify and extract messages
      const parsed = this.classifyEntry(entry, timestamp, msgUsage, toolNameById);
      if (parsed.length > 0) {
        messages.push(...parsed);
      }

      // Detect plan mode
      if (!hasPlan) {
        hasPlan = this.detectPlanMode(entry);
      }

      if (!model && entry.message?.model) {
        model = entry.message.model;
      }
    }

    const durationMinutes =
      firstTs && lastTs
        ? (new Date(lastTs).getTime() - new Date(firstTs).getTime()) / 60000
        : 0;

    return {
      messages,
      summary: {
        sessionFile: sessionId,
        inputTokens,
        outputTokens,
        cacheReadTokens,
        cacheWriteTokens,
        costUSD: Math.round(costUSD * 10000) / 10000,
        estimatedCostUSD: costUSD > 0 ? 0 : calculateCost(
          { inputTokens, outputTokens, cacheWriteTokens, cacheReadTokens }, model
        ),
        model,
        durationMinutes: Math.round(durationMinutes * 10) / 10,
        messageCount: messages.filter(
          (m) => m.type === 'user' || m.type === 'assistant'
        ).length,
        hasPlan,
        subagents: [],
        startedAt: firstTs,
        endedAt: lastTs,
      },
    };
  }

  /**
   * Aggregate token analytics across all projects for the dashboard.
   */
  async getTokenAnalytics(days?: number): Promise<AnalyticsResult> {
    const projectsDir = path.join(this.claudeDir, 'projects');
    const cutoff = days
      ? new Date(Date.now() - days * 86400000).toISOString()
      : undefined;

    let projectDirs: string[];
    try {
      projectDirs = await fs.readdir(projectsDir);
    } catch {
      return this.emptyAnalytics();
    }

    const totals: AnalyticsTotals = {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUSD: 0,
      estimatedCostUSD: 0,
      sessions: 0,
      messages: 0,
    };

    const dailyMap = new Map<string, DailyEntry>();
    // Keyed by the raw (encoded) project directory name, not the display name —
    // the display name is only resolved once we've seen a session's real `cwd`,
    // so two unrelated worktrees can never collide under a guessed name.
    const projectMap = new Map<string, ProjectEntry>();
    const hourlyMap = new Map<string, HourlyEntry>();

    for (const rawName of projectDirs) {
      const projectPath = path.join(projectsDir, rawName);
      const stat = await fs.stat(projectPath).catch(() => null);
      if (!stat?.isDirectory()) continue;

      let projectEntry = projectMap.get(rawName);
      if (!projectEntry) {
        projectEntry = {
          project: this.decodeProjectName(rawName),
          inputTokens: 0,
          outputTokens: 0,
          costUSD: 0,
          estimatedCostUSD: 0,
          sessions: 0,
        };
        projectMap.set(rawName, projectEntry);
      }

      // JSONL files live directly in the project dir as {sessionId}.jsonl
      const jsonlFiles = await this.getJsonlFiles(projectPath);

      for (const jsonlFile of jsonlFiles) {
          const filePath = path.join(projectPath, jsonlFile);
          const summary = await this.summarizeSession(filePath, cutoff);
          if (!summary) continue;

          if (summary.cwd) {
            projectEntry.project = this.leafName(summary.cwd);
          }

          totals.inputTokens += summary.inputTokens;
          totals.outputTokens += summary.outputTokens;
          totals.cacheReadTokens += summary.cacheReadTokens;
          totals.cacheWriteTokens += summary.cacheWriteTokens;
          totals.costUSD += summary.costUSD;
          totals.estimatedCostUSD += summary.estimatedCostUSD;
          totals.sessions++;
          totals.messages += summary.messageCount;

          projectEntry.inputTokens += summary.inputTokens;
          projectEntry.outputTokens += summary.outputTokens;
          projectEntry.costUSD += summary.costUSD;
          projectEntry.estimatedCostUSD += summary.estimatedCostUSD;
          projectEntry.sessions++;

          // Aggregate daily
          if (summary.startedAt) {
            const date = summary.startedAt.slice(0, 10); // YYYY-MM-DD
            let daily = dailyMap.get(date);
            if (!daily) {
              daily = {
                date,
                inputTokens: 0,
                outputTokens: 0,
                cacheReadTokens: 0,
                costUSD: 0,
                estimatedCostUSD: 0,
                sessions: 0,
              };
              dailyMap.set(date, daily);
            }
            daily.inputTokens += summary.inputTokens;
            daily.outputTokens += summary.outputTokens;
            daily.cacheReadTokens += summary.cacheReadTokens;
            daily.costUSD += summary.costUSD;
            daily.estimatedCostUSD += summary.estimatedCostUSD;
            daily.sessions++;

            // Hourly aggregation
            const hour = new Date(summary.startedAt).getHours();
            const hourlyKey = `${date}|${hour}`;
            let hourly = hourlyMap.get(hourlyKey);
            if (!hourly) {
              hourly = { date, hour, costUSD: 0, estimatedCostUSD: 0, sessions: 0 };
              hourlyMap.set(hourlyKey, hourly);
            }
            hourly.costUSD += summary.costUSD;
            hourly.estimatedCostUSD += summary.estimatedCostUSD;
            hourly.sessions++;
          }
        }
      }

    totals.costUSD = Math.round(totals.costUSD * 10000) / 10000;
    totals.estimatedCostUSD = Math.round(totals.estimatedCostUSD * 10000) / 10000;

    const daily = Array.from(dailyMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    const byProject = Array.from(projectMap.values())
      .filter((p) => p.sessions > 0)
      .sort((a, b) => b.inputTokens + b.outputTokens - (a.inputTokens + a.outputTokens));

    const hourly = Array.from(hourlyMap.values()).sort((a, b) =>
      a.date === b.date ? a.hour - b.hour : a.date.localeCompare(b.date)
    );

    return { totals, daily, byProject, hourly };
  }

  /**
   * Get summaries for all sessions within a single project directory.
   * Much faster than getTokenAnalytics since it only scans one project.
   */
  async getProjectSessions(projectPath: string): Promise<SessionSummary[]> {
    const results: SessionSummary[] = [];

    // JSONL files live directly in the project dir as {sessionId}.jsonl
    const topLevelJsonl = await this.getJsonlFiles(projectPath);
    for (const jsonlFile of topLevelJsonl) {
      const filePath = path.join(projectPath, jsonlFile);
      const summary = await this.summarizeSession(filePath);
      if (summary) {
        const sessionId = jsonlFile.replace(/\.jsonl$/, '');
        summary.sessionFile = sessionId;

        // Scan for subagents in {sessionId}/subagents/
        summary.subagents = await this.scanSubagents(projectPath, sessionId);
        results.push(summary);
      }
    }

    return results.sort((a, b) => {
      const tsA = a.startedAt ?? '';
      const tsB = b.startedAt ?? '';
      return tsB.localeCompare(tsA);
    });
  }

  /**
   * Flat, most-recent-first list of session summaries across every project —
   * powers the console's cross-project "recent sessions" list. Subagent
   * sub-sessions are intentionally excluded (they'd drown out top-level runs).
   */
  async getRecentSessions(opts?: { limit?: number; days?: number }): Promise<RecentSessionEntry[]> {
    const limit = opts?.limit ?? 30;
    const projectsDir = path.join(this.claudeDir, 'projects');
    const cutoff = opts?.days
      ? new Date(Date.now() - opts.days * 86400000).toISOString()
      : undefined;

    let projectDirs: string[];
    try {
      projectDirs = await fs.readdir(projectsDir);
    } catch {
      return [];
    }

    const entries: RecentSessionEntry[] = [];

    for (const rawName of projectDirs) {
      const projectPath = path.join(projectsDir, rawName);
      const stat = await fs.stat(projectPath).catch(() => null);
      if (!stat?.isDirectory()) continue;

      const jsonlFiles = await this.getJsonlFiles(projectPath);

      // Resolve once per project dir, from whichever session's cwd we find first —
      // falls back to the (lossy) decoded raw name only if no session carries one.
      let projectName: string | undefined;
      const projectSummaries: Array<{ jsonlFile: string; summary: SessionSummary }> = [];

      for (const jsonlFile of jsonlFiles) {
        const filePath = path.join(projectPath, jsonlFile);
        const summary = await this.summarizeSession(filePath, cutoff);
        if (!summary) continue;
        if (!projectName && summary.cwd) projectName = this.leafName(summary.cwd);
        projectSummaries.push({ jsonlFile, summary });
      }

      if (!projectName) projectName = this.decodeProjectName(rawName);

      for (const { jsonlFile, summary } of projectSummaries) {
        entries.push({
          ...summary,
          sessionFile: jsonlFile.replace(/\.jsonl$/, ''),
          project: projectName,
          projectRawName: rawName,
          projectPath,
        });
      }
    }

    entries.sort((a, b) => (b.startedAt ?? '').localeCompare(a.startedAt ?? ''));
    return entries.slice(0, limit);
  }

  private async scanSubagents(projectPath: string, sessionId: string): Promise<SubagentInfo[]> {
    const subagentsDir = path.join(projectPath, sessionId, 'subagents');
    const subagents: SubagentInfo[] = [];

    const jsonlFiles = await this.getJsonlFiles(subagentsDir);
    for (const jsonlFile of jsonlFiles) {
      const agentId = jsonlFile.replace(/\.jsonl$/, '');
      const metaPath = path.join(subagentsDir, `${agentId}.meta.json`);
      const meta = await this.readJson<{ agentType?: string; description?: string }>(metaPath);

      const filePath = path.join(subagentsDir, jsonlFile);
      const summary = await this.summarizeSession(filePath);

      subagents.push({
        id: agentId,
        agentType: meta?.agentType ?? 'unknown',
        description: meta?.description ?? '',
        sessionFile: `${sessionId}/subagents/${jsonlFile.replace(/\.jsonl$/, '')}`,
        inputTokens: summary?.inputTokens ?? 0,
        outputTokens: summary?.outputTokens ?? 0,
        costUSD: summary?.costUSD ?? 0,
        messageCount: summary?.messageCount ?? 0,
        durationMinutes: summary?.durationMinutes ?? 0,
        startedAt: summary?.startedAt,
      });
    }

    return subagents.sort((a, b) => {
      const tsA = a.startedAt ?? '';
      const tsB = b.startedAt ?? '';
      return tsA.localeCompare(tsB);
    });
  }

  private async readJson<T>(filePath: string): Promise<T | null> {
    try {
      const content = await fs.readFile(filePath, 'utf-8');
      return JSON.parse(content) as T;
    } catch {
      return null;
    }
  }

  // ---- Private helpers ----

  private async readJsonlLines(filePath: string): Promise<Record<string, any>[]> {
    const results: Record<string, any>[] = [];
    try {
      const stream = createReadStream(filePath, 'utf-8');
      const rl = readline.createInterface({ input: stream });
      for await (const line of rl) {
        if (!line.trim()) continue;
        try {
          results.push(JSON.parse(line));
        } catch {
          // skip malformed lines
        }
      }
    } catch {
      // file missing or unreadable
    }
    return results;
  }

  private classifyEntry(
    entry: Record<string, any>,
    timestamp: string,
    usage?: ParsedMessage['usage'],
    // Maps a tool_use block's id to its tool name, so the tool_result entry
    // that references it later (only carries the id) can show a real name
    // instead of a raw UUID. Populated as tool_use blocks are seen; mutated
    // in place across the whole session by the caller.
    toolNameById?: Map<string, string>
  ): ParsedMessage[] {
    const messages: ParsedMessage[] = [];

    // System messages
    if (entry.type === 'system') {
      messages.push({
        type: 'system',
        timestamp,
        content: typeof entry.message === 'string' ? entry.message : JSON.stringify(entry.message),
        usage,
        costUSD: entry.costUSD,
      });
      return messages;
    }

    // User messages. Claude Code JSONL records these as `type: "user"` with the
    // role nested at `message.role` — there is no top-level `entry.role` and no
    // `type: "human"`. A user entry's content can also carry `tool_result`
    // blocks (the actual home of tool results — `type: "tool_result"` never
    // appears as a top-level entry type), so those are split out here too.
    if (entry.type === 'user' || entry.message?.role === 'user') {
      const contentBlocks = entry.message?.content;

      if (typeof contentBlocks === 'string') {
        messages.push({
          type: 'user',
          timestamp,
          content: contentBlocks,
          usage,
          costUSD: entry.costUSD,
        });
        return messages;
      }

      if (Array.isArray(contentBlocks)) {
        for (const block of contentBlocks) {
          if (block.type === 'text') {
            messages.push({
              type: 'user',
              timestamp,
              content: block.text,
              usage,
              costUSD: entry.costUSD,
            });
          } else if (block.type === 'tool_result') {
            messages.push({
              type: 'tool_result',
              timestamp,
              content: typeof block.content === 'string' ? block.content : JSON.stringify(block.content ?? ''),
              toolName: toolNameById?.get(block.tool_use_id) ?? block.tool_use_id,
              toolResult: block.content,
            });
          }
        }
        return messages;
      }

      // Fallback
      messages.push({
        type: 'user',
        timestamp,
        content: JSON.stringify(contentBlocks ?? entry.message ?? ''),
        usage,
        costUSD: entry.costUSD,
      });
      return messages;
    }

    // Assistant messages (may contain text + tool_use blocks)
    if (entry.type === 'assistant' || entry.role === 'assistant') {
      const contentBlocks = entry.message?.content;

      if (typeof contentBlocks === 'string') {
        messages.push({
          type: 'assistant',
          timestamp,
          content: contentBlocks,
          usage,
          costUSD: entry.costUSD,
        });
        return messages;
      }

      if (Array.isArray(contentBlocks)) {
        for (const block of contentBlocks) {
          if (block.type === 'text') {
            messages.push({
              type: 'assistant',
              timestamp,
              content: block.text,
              usage,
              costUSD: entry.costUSD,
            });
          } else if (block.type === 'thinking') {
            messages.push({
              type: 'thinking',
              timestamp,
              content: block.thinking ?? '',
              usage,
              costUSD: entry.costUSD,
            });
          } else if (block.type === 'tool_use') {
            if (toolNameById && block.id) toolNameById.set(block.id, block.name);
            messages.push({
              type: 'tool_call',
              timestamp,
              content: `Tool: ${block.name}`,
              toolName: block.name,
              toolInput: block.input,
            });
          }
        }
        return messages;
      }

      // Fallback
      messages.push({
        type: 'assistant',
        timestamp,
        content: JSON.stringify(contentBlocks ?? ''),
        usage,
        costUSD: entry.costUSD,
      });
      return messages;
    }

    // Tool results (defensive fallback — in practice these arrive as blocks
    // inside a user entry's content, handled above; kept in case a future
    // format ever emits this as its own top-level entry type).
    if (entry.type === 'tool_result') {
      messages.push({
        type: 'tool_result',
        timestamp,
        content: typeof entry.content === 'string' ? entry.content : JSON.stringify(entry.content ?? ''),
        toolName: toolNameById?.get(entry.tool_use_id) ?? entry.tool_use_id,
        toolResult: entry.content,
      });
      return messages;
    }

    return messages;
  }

  private detectPlanMode(entry: Record<string, any>): boolean {
    const contentBlocks = entry.message?.content;
    if (!Array.isArray(contentBlocks)) return false;
    return contentBlocks.some(
      (block: any) =>
        block.type === 'tool_use' &&
        (block.name === 'EnterPlanMode' || block.name === 'ExitPlanMode')
    );
  }

  private async summarizeSession(
    filePath: string,
    cutoff?: string
  ): Promise<SessionSummary | null> {
    let inputTokens = 0;
    let outputTokens = 0;
    let cacheReadTokens = 0;
    let cacheWriteTokens = 0;
    let costUSD = 0;
    let messageCount = 0;
    let firstTs: string | undefined;
    let lastTs: string | undefined;
    let hasPlan = false;
    let model: string | undefined;
    let cwd: string | undefined;
    // A single assistant turn is split across several JSONL lines (thinking,
    // tool_use, text — each its own line) that all repeat the SAME message.id
    // and the SAME cumulative usage/cost for that turn. Counting every line
    // inflates totals by 2x+; only the first line per id contributes.
    const seenMessageIds = new Set<string>();

    try {
      const stream = createReadStream(filePath, 'utf-8');
      const rl = readline.createInterface({ input: stream });

      for await (const line of rl) {
        if (!line.trim()) continue;
        let entry: Record<string, any>;
        try {
          entry = JSON.parse(line);
        } catch {
          continue;
        }

        // Captured regardless of the cutoff filter below — a session can span
        // across the cutoff boundary and we still want its real project name.
        if (!cwd && typeof entry.cwd === 'string') {
          cwd = entry.cwd;
        }

        const ts = entry.timestamp;
        if (cutoff && ts && ts < cutoff) continue;

        if (ts) {
          if (!firstTs || ts < firstTs) firstTs = ts;
          if (!lastTs || ts > lastTs) lastTs = ts;
        }

        const dedupKey = this.dedupKey(entry);
        const isDup = dedupKey != null && seenMessageIds.has(dedupKey);
        if (dedupKey != null) seenMessageIds.add(dedupKey);

        if (!isDup && typeof entry.costUSD === 'number') {
          costUSD += entry.costUSD;
        }

        const usage = entry.message?.usage;
        if (usage) {
          messageCount++;
          if (!isDup) {
            inputTokens += usage.input_tokens ?? 0;
            outputTokens += usage.output_tokens ?? 0;
            cacheReadTokens += usage.cache_read_input_tokens ?? 0;
            cacheWriteTokens += usage.cache_creation_input_tokens ?? 0;
          }
        }

        if (!hasPlan) {
          hasPlan = this.detectPlanMode(entry);
        }

        if (!model && entry.message?.model) {
          model = entry.message.model;
        }
      }
    } catch {
      return null;
    }

    if (messageCount === 0) return null;

    const durationMinutes =
      firstTs && lastTs
        ? (new Date(lastTs).getTime() - new Date(firstTs).getTime()) / 60000
        : 0;

    const hasRealCost = costUSD > 0;
    const estimatedCostUSD = !hasRealCost && messageCount > 0
      ? calculateCost({ inputTokens, outputTokens, cacheWriteTokens, cacheReadTokens }, model)
      : 0;

    return {
      sessionFile: path.basename(filePath),
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      costUSD: Math.round(costUSD * 10000) / 10000,
      estimatedCostUSD,
      durationMinutes: Math.round(durationMinutes * 10) / 10,
      messageCount,
      hasPlan,
      model,
      subagents: [],
      startedAt: firstTs,
      endedAt: lastTs,
      cwd,
    };
  }

  private decodeProjectName(rawName: string): string {
    const parts = rawName.replace(/^[Cc]--/, '').split('-');
    return parts[parts.length - 1] || rawName;
  }

  // Last path segment of a cwd, handling both Windows (\) and POSIX (/) separators.
  // Mirrors JsonParserService.leafName — the two services intentionally agree on
  // how a project's display name is derived so cross-referencing by name works.
  private leafName(cwd: string): string {
    const parts = cwd.split(/[\\/]/).filter(Boolean);
    return parts[parts.length - 1] || cwd;
  }

  // Identifies which JSONL lines are fragments of the same assistant turn, so
  // token/cost totals aren't counted once per fragment. Prefers message.id
  // (shared across every fragment of one turn); falls back to the line's own
  // uuid when message.id is absent (nothing to dedupe against, but still lets
  // us tell entries apart). Returns null only when neither is present.
  private dedupKey(entry: Record<string, any>): string | null {
    if (entry.message?.id) return `m:${entry.message.id}`;
    if (entry.uuid) return `u:${entry.uuid}`;
    return null;
  }

  private async getJsonlFiles(dirPath: string): Promise<string[]> {
    try {
      const entries = await fs.readdir(dirPath);
      return entries.filter((e) => e.endsWith('.jsonl'));
    } catch {
      return [];
    }
  }

  private emptyAnalytics(): AnalyticsResult {
    return {
      totals: {
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costUSD: 0,
        estimatedCostUSD: 0,
        sessions: 0,
        messages: 0,
      },
      daily: [],
      byProject: [],
      hourly: [],
    };
  }
}
