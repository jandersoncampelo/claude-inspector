import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { createReadStream } from 'node:fs';

interface RawStatsCache {
  version: number;
  lastComputed: string;
  dailyActivity: Array<{
    date: string;
    messageCount: number;
    sessionCount: number;
    toolCallCount: number;
  }>;
}

export interface ProjectInfo {
  name: string;
  rawName: string;
  path: string;
  size: number;
  sessionCount: number;
  lastActivity: number;
  sessions: Array<{
    sessionId: string;
    pid?: number;
    startedAt?: number;
    cwd?: string;
    taskCount: number;
  }>;
}

export interface StatsData {
  totalProjects: number;
  totalCommands: number;
  totalSessions: number;
  totalPlans: number;
  dailyActivity: Array<{
    date: string;
    messageCount: number;
    sessionCount: number;
    toolCallCount: number;
  }>;
}

export interface SettingsData {
  raw: Record<string, unknown>;
  permissions: string[];
  hooks: Array<{ event: string; file: string; command: string }>;
  plugins: Array<{ name: string; version?: string; size: number }>;
  skills: Array<{ name: string; directory: string; description?: string }>;
  agents: Array<{ name: string; file: string; role: string }>;
}

export class JsonParserService {
  private claudeDir: string;

  constructor(claudeDir: string) {
    this.claudeDir = claudeDir;
  }

  async getStats(): Promise<StatsData> {
    const statsPath = path.join(this.claudeDir, 'stats-cache.json');
    const plansDir = path.join(this.claudeDir, 'plans');
    const projectsDir = path.join(this.claudeDir, 'projects');

    const [statsRaw, historyCount, planCount, projectCount] = await Promise.all([
      this.readJson<RawStatsCache>(statsPath),
      this.countHistoryLines(),
      this.countEntries(plansDir),
      this.countProjectsWithSessions(projectsDir),
    ]);

    const totalSessions = statsRaw?.dailyActivity?.reduce(
      (sum, d) => sum + d.sessionCount, 0
    ) ?? 0;

    return {
      totalProjects: projectCount,
      totalCommands: historyCount,
      totalSessions,
      totalPlans: planCount,
      dailyActivity: statsRaw?.dailyActivity ?? [],
    };
  }

  async getProjects(getSizeFn: (dir: string) => Promise<number>): Promise<ProjectInfo[]> {
    const projectsDir = path.join(this.claudeDir, 'projects');
    const tasksDir = path.join(this.claudeDir, 'tasks');

    let projectDirs: string[];
    try {
      projectDirs = await fs.readdir(projectsDir);
    } catch {
      return [];
    }

    const projects: ProjectInfo[] = [];

    for (const rawName of projectDirs) {
      const projectPath = path.join(projectsDir, rawName);
      const stat = await fs.stat(projectPath).catch(() => null);
      if (!stat?.isDirectory()) continue;

      // A session is a `{uuid}.jsonl` file directly in the project dir.
      const jsonlFiles = await this.getJsonlFiles(projectPath);
      if (jsonlFiles.length === 0) continue;

      const sessions = [];
      let lastActivity = 0;
      let cwd: string | undefined;

      for (const jsonlFile of jsonlFiles) {
        const sessionId = jsonlFile.replace(/\.jsonl$/, '');
        const filePath = path.join(projectPath, jsonlFile);

        const meta = await this.readSessionMeta(filePath);
        if (!cwd && meta.cwd) cwd = meta.cwd;

        // Use file mtime as the reliable activity timestamp, falling back to
        // the first timestamp recorded inside the session.
        const fileStat = await fs.stat(filePath).catch(() => null);
        const mtime = fileStat?.mtimeMs ?? 0;
        const startedAt = meta.startedAt ?? (mtime || undefined);

        const taskCount = await this.countTasksForSession(tasksDir, sessionId);

        sessions.push({
          sessionId,
          pid: meta.pid,
          startedAt,
          cwd: meta.cwd,
          taskCount,
        });

        if (mtime > lastActivity) lastActivity = mtime;
      }

      // Prefer the real project name from the session's `cwd`; fall back to
      // decoding the encoded directory name.
      const name = cwd ? this.leafName(cwd) : this.decodeProjectName(rawName);
      const size = await getSizeFn(projectPath);

      projects.push({
        name,
        rawName,
        path: projectPath,
        size,
        sessionCount: sessions.length,
        lastActivity,
        sessions,
      });
    }

    return projects.sort((a, b) => b.lastActivity - a.lastActivity);
  }

  async getSettings(): Promise<SettingsData> {
    const settingsPath = path.join(this.claudeDir, 'settings.json');
    const hooksDir = path.join(this.claudeDir, 'hooks');
    const pluginsDir = path.join(this.claudeDir, 'plugins', 'cache');
    const skillsDir = path.join(this.claudeDir, 'skills');
    const agentsDir = path.join(this.claudeDir, 'agents');

    const raw = await this.readJson<Record<string, unknown>>(settingsPath) ?? {};

    const permissions = this.extractPermissions(raw);
    const hooks = await this.parseHooks(raw, hooksDir);
    const plugins = await this.parsePlugins(pluginsDir);
    const skills = await this.parseSkills(skillsDir);
    const agents = await this.parseAgents(agentsDir);

    return { raw, permissions, hooks, plugins, skills, agents };
  }

  // ---- Private helpers ----

  private async readJson<T>(filePath: string): Promise<T | null> {
    try {
      const content = await fs.readFile(filePath, 'utf-8');
      return JSON.parse(content) as T;
    } catch {
      return null;
    }
  }

  private async countHistoryLines(): Promise<number> {
    const historyPath = path.join(this.claudeDir, 'history.jsonl');
    let count = 0;
    try {
      const stream = createReadStream(historyPath, 'utf-8');
      const rl = readline.createInterface({ input: stream });
      for await (const _ of rl) {
        count++;
      }
    } catch {
      // file missing
    }
    return count;
  }

  private async countEntries(dirPath: string): Promise<number> {
    try {
      const entries = await fs.readdir(dirPath);
      return entries.length;
    } catch {
      return 0;
    }
  }

  // Count only project dirs that hold at least one session (.jsonl), matching
  // what getProjects surfaces — empty/placeholder dirs are ignored.
  private async countProjectsWithSessions(projectsDir: string): Promise<number> {
    let count = 0;
    try {
      const entries = await fs.readdir(projectsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const jsonlFiles = await this.getJsonlFiles(path.join(projectsDir, entry.name));
        if (jsonlFiles.length > 0) count++;
      }
    } catch {
      // projects dir missing
    }
    return count;
  }

  // Fallback only: derive a display name from the encoded directory name when
  // no `cwd` is found inside the session. Note this is lossy for names that
  // themselves contain hyphens (e.g. "claude-inspector" -> "inspector").
  private decodeProjectName(rawName: string): string {
    // "C--Users-janderson-souza-source-DIANA" -> "DIANA"
    const parts = rawName.replace(/^[Cc]--/, '').split('-');
    return parts[parts.length - 1] || rawName;
  }

  // Last path segment of a cwd, handling both Windows (\) and POSIX (/) separators.
  private leafName(cwd: string): string {
    const parts = cwd.split(/[\\/]/).filter(Boolean);
    return parts[parts.length - 1] || cwd;
  }

  private async getJsonlFiles(dirPath: string): Promise<string[]> {
    try {
      const entries = await fs.readdir(dirPath);
      return entries.filter((e) => e.endsWith('.jsonl'));
    } catch {
      return [];
    }
  }

  // Read a session's `cwd`, start timestamp and pid straight from its .jsonl,
  // scanning only until those are found (cwd often appears after the first line).
  private async readSessionMeta(
    filePath: string
  ): Promise<{ cwd?: string; startedAt?: number; pid?: number }> {
    let cwd: string | undefined;
    let startedAt: number | undefined;
    let pid: number | undefined;

    try {
      const stream = createReadStream(filePath, 'utf-8');
      const rl = readline.createInterface({ input: stream });
      try {
        for await (const line of rl) {
          if (!line.trim()) continue;
          let entry: Record<string, unknown>;
          try {
            entry = JSON.parse(line);
          } catch {
            continue;
          }

          if (startedAt === undefined && typeof entry['timestamp'] === 'string') {
            const t = Date.parse(entry['timestamp'] as string);
            if (!Number.isNaN(t)) startedAt = t;
          }
          if (cwd === undefined && typeof entry['cwd'] === 'string') {
            cwd = entry['cwd'] as string;
          }
          if (pid === undefined && typeof entry['pid'] === 'number') {
            pid = entry['pid'] as number;
          }

          if (cwd !== undefined && startedAt !== undefined) break;
        }
      } finally {
        rl.close();
        stream.destroy();
      }
    } catch {
      // file missing or unreadable
    }

    return { cwd, startedAt, pid };
  }

  private async countTasksForSession(tasksDir: string, sessionId: string): Promise<number> {
    const sessionTaskDir = path.join(tasksDir, sessionId);
    try {
      const files = await fs.readdir(sessionTaskDir);
      return files.filter(f => f.endsWith('.json')).length;
    } catch {
      return 0;
    }
  }

  private extractPermissions(settings: Record<string, unknown>): string[] {
    const perms = settings['permissions'] as Record<string, string[]> | undefined;
    if (!perms || !perms['allow']) return [];
    return perms['allow'];
  }

  private async parseHooks(
    settings: Record<string, unknown>,
    hooksDir: string
  ): Promise<SettingsData['hooks']> {
    const hooksConfig = settings['hooks'] as Record<string, unknown[]> | undefined;
    if (!hooksConfig) return [];

    const results: SettingsData['hooks'] = [];
    for (const [event, handlers] of Object.entries(hooksConfig)) {
      for (const handler of handlers as Array<Record<string, string>>) {
        results.push({
          event,
          file: handler['command'] ?? '',
          command: handler['command'] ?? '',
        });
      }
    }
    return results;
  }

  private async parsePlugins(pluginsDir: string): Promise<SettingsData['plugins']> {
    const results: SettingsData['plugins'] = [];
    try {
      const orgs = await fs.readdir(pluginsDir, { withFileTypes: true });
      for (const org of orgs) {
        if (!org.isDirectory()) continue;
        const orgPath = path.join(pluginsDir, org.name);
        const plugins = await fs.readdir(orgPath, { withFileTypes: true });
        for (const plugin of plugins) {
          if (!plugin.isDirectory()) continue;
          const pluginPath = path.join(orgPath, plugin.name);
          const versions = await fs.readdir(pluginPath);
          results.push({
            name: plugin.name,
            version: versions[versions.length - 1],
            size: 0,
          });
        }
      }
    } catch {
      // skip
    }
    return results;
  }

  private async parseSkills(skillsDir: string): Promise<SettingsData['skills']> {
    const results: SettingsData['skills'] = [];
    try {
      const entries = await fs.readdir(skillsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        results.push({
          name: entry.name,
          directory: path.join(skillsDir, entry.name),
        });
      }
    } catch {
      // skip
    }
    return results;
  }

  private async parseAgents(agentsDir: string): Promise<SettingsData['agents']> {
    const results: SettingsData['agents'] = [];
    try {
      const files = await fs.readdir(agentsDir);
      for (const file of files) {
        if (!file.endsWith('.md')) continue;
        const role = file.replace(/\.md$/, '').replace(/^gsd-/, '');
        results.push({
          name: role,
          file: path.join(agentsDir, file),
          role,
        });
      }
    } catch {
      // skip
    }
    return results;
  }
}
