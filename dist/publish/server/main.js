"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// apps/server/src/main.ts
var main_exports = {};
__export(main_exports, {
  createHandlers: () => createHandlers,
  createServer: () => createServer,
  start: () => start
});
module.exports = __toCommonJS(main_exports);
var import_node_http = __toESM(require("node:http"));
var import_node_fs4 = __toESM(require("node:fs"));
var import_node_path6 = __toESM(require("node:path"));
var import_node_os2 = __toESM(require("node:os"));

// apps/server/src/services/filesystem.ts
var import_promises = __toESM(require("node:fs/promises"));
var import_node_path = __toESM(require("node:path"));
var import_node_os = __toESM(require("node:os"));
var FileSystemService = class {
  claudeDir;
  constructor(claudeDir) {
    this.claudeDir = claudeDir ?? import_node_path.default.join(import_node_os.default.homedir(), ".claude");
  }
  async getDirectorySize(dirPath) {
    let total = 0;
    try {
      const entries = await import_promises.default.readdir(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = import_node_path.default.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          total += await this.getDirectorySize(fullPath);
        } else {
          const stat = await import_promises.default.stat(fullPath);
          total += stat.size;
        }
      }
    } catch {
    }
    return total;
  }
  getClaudeDir() {
    return this.claudeDir;
  }
};

// apps/server/src/services/json-parser.ts
var import_promises2 = __toESM(require("node:fs/promises"));
var import_node_path2 = __toESM(require("node:path"));
var import_node_readline = __toESM(require("node:readline"));
var import_node_fs = require("node:fs");
var JsonParserService = class {
  claudeDir;
  constructor(claudeDir) {
    this.claudeDir = claudeDir;
  }
  async getStats() {
    const statsPath = import_node_path2.default.join(this.claudeDir, "stats-cache.json");
    const plansDir = import_node_path2.default.join(this.claudeDir, "plans");
    const projectsDir = import_node_path2.default.join(this.claudeDir, "projects");
    const [statsRaw, historyCount, planCount, projectCount] = await Promise.all([
      this.readJson(statsPath),
      this.countHistoryLines(),
      this.countEntries(plansDir),
      this.countProjectsWithSessions(projectsDir)
    ]);
    const totalSessions = statsRaw?.dailyActivity?.reduce(
      (sum, d) => sum + d.sessionCount,
      0
    ) ?? 0;
    return {
      totalProjects: projectCount,
      totalCommands: historyCount,
      totalSessions,
      totalPlans: planCount,
      dailyActivity: statsRaw?.dailyActivity ?? []
    };
  }
  async getProjects(getSizeFn) {
    const projectsDir = import_node_path2.default.join(this.claudeDir, "projects");
    const tasksDir = import_node_path2.default.join(this.claudeDir, "tasks");
    let projectDirs;
    try {
      projectDirs = await import_promises2.default.readdir(projectsDir);
    } catch {
      return [];
    }
    const projects = [];
    for (const rawName of projectDirs) {
      const projectPath = import_node_path2.default.join(projectsDir, rawName);
      const stat = await import_promises2.default.stat(projectPath).catch(() => null);
      if (!stat?.isDirectory()) continue;
      const jsonlFiles = await this.getJsonlFiles(projectPath);
      if (jsonlFiles.length === 0) continue;
      const sessions = [];
      let lastActivity = 0;
      let cwd;
      for (const jsonlFile of jsonlFiles) {
        const sessionId = jsonlFile.replace(/\.jsonl$/, "");
        const filePath = import_node_path2.default.join(projectPath, jsonlFile);
        const meta = await this.readSessionMeta(filePath);
        if (!cwd && meta.cwd) cwd = meta.cwd;
        const fileStat = await import_promises2.default.stat(filePath).catch(() => null);
        const mtime = fileStat?.mtimeMs ?? 0;
        const startedAt = meta.startedAt ?? (mtime || void 0);
        const taskCount = await this.countTasksForSession(tasksDir, sessionId);
        sessions.push({
          sessionId,
          pid: meta.pid,
          startedAt,
          cwd: meta.cwd,
          taskCount
        });
        if (mtime > lastActivity) lastActivity = mtime;
      }
      const name = cwd ? this.leafName(cwd) : this.decodeProjectName(rawName);
      const size = await getSizeFn(projectPath);
      projects.push({
        name,
        rawName,
        path: projectPath,
        size,
        sessionCount: sessions.length,
        lastActivity,
        sessions
      });
    }
    return projects.sort((a, b) => b.lastActivity - a.lastActivity);
  }
  async getSettings() {
    const settingsPath = import_node_path2.default.join(this.claudeDir, "settings.json");
    const hooksDir = import_node_path2.default.join(this.claudeDir, "hooks");
    const pluginsDir = import_node_path2.default.join(this.claudeDir, "plugins", "cache");
    const skillsDir = import_node_path2.default.join(this.claudeDir, "skills");
    const agentsDir = import_node_path2.default.join(this.claudeDir, "agents");
    const raw = await this.readJson(settingsPath) ?? {};
    const permissions = this.extractPermissions(raw);
    const hooks = await this.parseHooks(raw, hooksDir);
    const plugins = await this.parsePlugins(pluginsDir);
    const skills = await this.parseSkills(skillsDir);
    const agents = await this.parseAgents(agentsDir);
    return { raw, permissions, hooks, plugins, skills, agents };
  }
  // ---- Private helpers ----
  async readJson(filePath) {
    try {
      const content = await import_promises2.default.readFile(filePath, "utf-8");
      return JSON.parse(content);
    } catch {
      return null;
    }
  }
  async countHistoryLines() {
    const historyPath = import_node_path2.default.join(this.claudeDir, "history.jsonl");
    let count = 0;
    try {
      const stream = (0, import_node_fs.createReadStream)(historyPath, "utf-8");
      const rl = import_node_readline.default.createInterface({ input: stream });
      for await (const _ of rl) {
        count++;
      }
    } catch {
    }
    return count;
  }
  async countEntries(dirPath) {
    try {
      const entries = await import_promises2.default.readdir(dirPath);
      return entries.length;
    } catch {
      return 0;
    }
  }
  // Count only project dirs that hold at least one session (.jsonl), matching
  // what getProjects surfaces — empty/placeholder dirs are ignored.
  async countProjectsWithSessions(projectsDir) {
    let count = 0;
    try {
      const entries = await import_promises2.default.readdir(projectsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const jsonlFiles = await this.getJsonlFiles(import_node_path2.default.join(projectsDir, entry.name));
        if (jsonlFiles.length > 0) count++;
      }
    } catch {
    }
    return count;
  }
  // Fallback only: derive a display name from the encoded directory name when
  // no `cwd` is found inside the session. Note this is lossy for names that
  // themselves contain hyphens (e.g. "claude-inspector" -> "inspector").
  decodeProjectName(rawName) {
    const parts = rawName.replace(/^[Cc]--/, "").split("-");
    return parts[parts.length - 1] || rawName;
  }
  // Last path segment of a cwd, handling both Windows (\) and POSIX (/) separators.
  leafName(cwd) {
    const parts = cwd.split(/[\\/]/).filter(Boolean);
    return parts[parts.length - 1] || cwd;
  }
  async getJsonlFiles(dirPath) {
    try {
      const entries = await import_promises2.default.readdir(dirPath);
      return entries.filter((e) => e.endsWith(".jsonl"));
    } catch {
      return [];
    }
  }
  // Read a session's `cwd`, start timestamp and pid straight from its .jsonl,
  // scanning only until those are found (cwd often appears after the first line).
  async readSessionMeta(filePath) {
    let cwd;
    let startedAt;
    let pid;
    try {
      const stream = (0, import_node_fs.createReadStream)(filePath, "utf-8");
      const rl = import_node_readline.default.createInterface({ input: stream });
      try {
        for await (const line of rl) {
          if (!line.trim()) continue;
          let entry;
          try {
            entry = JSON.parse(line);
          } catch {
            continue;
          }
          if (startedAt === void 0 && typeof entry["timestamp"] === "string") {
            const t = Date.parse(entry["timestamp"]);
            if (!Number.isNaN(t)) startedAt = t;
          }
          if (cwd === void 0 && typeof entry["cwd"] === "string") {
            cwd = entry["cwd"];
          }
          if (pid === void 0 && typeof entry["pid"] === "number") {
            pid = entry["pid"];
          }
          if (cwd !== void 0 && startedAt !== void 0) break;
        }
      } finally {
        rl.close();
        stream.destroy();
      }
    } catch {
    }
    return { cwd, startedAt, pid };
  }
  async countTasksForSession(tasksDir, sessionId) {
    const sessionTaskDir = import_node_path2.default.join(tasksDir, sessionId);
    try {
      const files = await import_promises2.default.readdir(sessionTaskDir);
      return files.filter((f) => f.endsWith(".json")).length;
    } catch {
      return 0;
    }
  }
  extractPermissions(settings) {
    const perms = settings["permissions"];
    if (!perms || !perms["allow"]) return [];
    return perms["allow"];
  }
  async parseHooks(settings, hooksDir) {
    const hooksConfig = settings["hooks"];
    if (!hooksConfig) return [];
    const results = [];
    for (const [event, handlers] of Object.entries(hooksConfig)) {
      for (const handler of handlers) {
        results.push({
          event,
          file: handler["command"] ?? "",
          command: handler["command"] ?? ""
        });
      }
    }
    return results;
  }
  async parsePlugins(pluginsDir) {
    const results = [];
    try {
      const orgs = await import_promises2.default.readdir(pluginsDir, { withFileTypes: true });
      for (const org of orgs) {
        if (!org.isDirectory()) continue;
        const orgPath = import_node_path2.default.join(pluginsDir, org.name);
        const plugins = await import_promises2.default.readdir(orgPath, { withFileTypes: true });
        for (const plugin of plugins) {
          if (!plugin.isDirectory()) continue;
          const pluginPath = import_node_path2.default.join(orgPath, plugin.name);
          const versions = await import_promises2.default.readdir(pluginPath);
          results.push({
            name: plugin.name,
            version: versions[versions.length - 1],
            size: 0
          });
        }
      }
    } catch {
    }
    return results;
  }
  async parseSkills(skillsDir) {
    const results = [];
    try {
      const entries = await import_promises2.default.readdir(skillsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        results.push({
          name: entry.name,
          directory: import_node_path2.default.join(skillsDir, entry.name)
        });
      }
    } catch {
    }
    return results;
  }
  async parseAgents(agentsDir) {
    const results = [];
    try {
      const files = await import_promises2.default.readdir(agentsDir);
      for (const file of files) {
        if (!file.endsWith(".md")) continue;
        const role = file.replace(/\.md$/, "").replace(/^gsd-/, "");
        results.push({
          name: role,
          file: import_node_path2.default.join(agentsDir, file),
          role
        });
      }
    } catch {
    }
    return results;
  }
};

// apps/server/src/services/session-parser.ts
var import_promises3 = __toESM(require("node:fs/promises"));
var import_node_path3 = __toESM(require("node:path"));
var import_node_readline2 = __toESM(require("node:readline"));
var import_node_fs2 = require("node:fs");

// apps/server/src/services/pricing-catalog.ts
function getModelPricing(model) {
  if (!model) return { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.3 };
  const m = model.toLowerCase();
  if (m.includes("opus-4-6") || m.includes("opus-4.6") || m.includes("opus-4-5") || m.includes("opus-4.5"))
    return { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 };
  if (m.includes("opus-4-1") || m.includes("opus-4.1") || m.includes("opus-4-0") || m.includes("opus-4.0"))
    return { input: 15, output: 75, cacheWrite: 18.75, cacheRead: 1.5 };
  if (m.includes("opus"))
    return { input: 15, output: 75, cacheWrite: 18.75, cacheRead: 1.5 };
  if (m.includes("sonnet"))
    return { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.3 };
  if (m.includes("haiku-4-5") || m.includes("haiku-4.5") || m.includes("haiku-4-0") || m.includes("haiku-4.0"))
    return { input: 1, output: 5, cacheWrite: 1.25, cacheRead: 0.1 };
  if (m.includes("haiku"))
    return { input: 0.25, output: 1.25, cacheWrite: 0.3, cacheRead: 0.03 };
  return { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.3 };
}
function calculateCost(tokens, model) {
  const pricing = getModelPricing(model);
  const cost = (tokens.inputTokens * pricing.input + tokens.outputTokens * pricing.output + tokens.cacheWriteTokens * pricing.cacheWrite + tokens.cacheReadTokens * pricing.cacheRead) / 1e6;
  return Math.round(cost * 1e4) / 1e4;
}

// apps/server/src/services/session-parser.ts
var SessionParserService = class {
  claudeDir;
  constructor(claudeDir) {
    this.claudeDir = claudeDir;
  }
  /**
   * Parse a single session's JSONL files and return all messages with full detail.
   * projectPath is the project directory, sessionId is the session subdirectory name.
   * Finds and concatenates all .jsonl files within that session subdirectory.
   */
  async getSessionDetail(projectPath, sessionId) {
    const filePath = sessionId.includes("/") ? import_node_path3.default.join(projectPath, `${sessionId}.jsonl`) : import_node_path3.default.join(projectPath, `${sessionId}.jsonl`);
    const allLines = await this.readJsonlLines(filePath);
    allLines.sort((a, b) => {
      const tsA = a.timestamp ?? "";
      const tsB = b.timestamp ?? "";
      return tsA.localeCompare(tsB);
    });
    const messages = [];
    let inputTokens = 0;
    let outputTokens = 0;
    let cacheReadTokens = 0;
    let cacheWriteTokens = 0;
    let costUSD = 0;
    let firstTs;
    let lastTs;
    let hasPlan = false;
    let model;
    const seenMessageIds = /* @__PURE__ */ new Set();
    const toolNameById = /* @__PURE__ */ new Map();
    for (const entry of allLines) {
      const timestamp = entry.timestamp ?? "";
      if (timestamp) {
        if (!firstTs || timestamp < firstTs) firstTs = timestamp;
        if (!lastTs || timestamp > lastTs) lastTs = timestamp;
      }
      const dedupKey = this.dedupKey(entry);
      const isDup = dedupKey != null && seenMessageIds.has(dedupKey);
      if (dedupKey != null) seenMessageIds.add(dedupKey);
      if (!isDup && typeof entry.costUSD === "number") {
        costUSD += entry.costUSD;
      }
      const usage = entry.message?.usage;
      let msgUsage;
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
          cacheWriteTokens: cacheWrite
        };
      }
      const parsed = this.classifyEntry(entry, timestamp, msgUsage, toolNameById);
      if (parsed.length > 0) {
        messages.push(...parsed);
      }
      if (!hasPlan) {
        hasPlan = this.detectPlanMode(entry);
      }
      if (!model && entry.message?.model) {
        model = entry.message.model;
      }
    }
    const durationMinutes = firstTs && lastTs ? (new Date(lastTs).getTime() - new Date(firstTs).getTime()) / 6e4 : 0;
    return {
      messages,
      summary: {
        sessionFile: sessionId,
        inputTokens,
        outputTokens,
        cacheReadTokens,
        cacheWriteTokens,
        costUSD: Math.round(costUSD * 1e4) / 1e4,
        estimatedCostUSD: costUSD > 0 ? 0 : calculateCost(
          { inputTokens, outputTokens, cacheWriteTokens, cacheReadTokens },
          model
        ),
        model,
        durationMinutes: Math.round(durationMinutes * 10) / 10,
        messageCount: messages.filter(
          (m) => m.type === "user" || m.type === "assistant"
        ).length,
        hasPlan,
        subagents: [],
        startedAt: firstTs,
        endedAt: lastTs
      }
    };
  }
  /**
   * Aggregate token analytics across all projects for the dashboard.
   */
  async getTokenAnalytics(days) {
    const projectsDir = import_node_path3.default.join(this.claudeDir, "projects");
    const cutoff = days ? new Date(Date.now() - days * 864e5).toISOString() : void 0;
    let projectDirs;
    try {
      projectDirs = await import_promises3.default.readdir(projectsDir);
    } catch {
      return this.emptyAnalytics();
    }
    const totals = {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUSD: 0,
      estimatedCostUSD: 0,
      sessions: 0,
      messages: 0
    };
    const dailyMap = /* @__PURE__ */ new Map();
    const projectMap = /* @__PURE__ */ new Map();
    const hourlyMap = /* @__PURE__ */ new Map();
    for (const rawName of projectDirs) {
      const projectPath = import_node_path3.default.join(projectsDir, rawName);
      const stat = await import_promises3.default.stat(projectPath).catch(() => null);
      if (!stat?.isDirectory()) continue;
      let projectEntry = projectMap.get(rawName);
      if (!projectEntry) {
        projectEntry = {
          project: this.decodeProjectName(rawName),
          inputTokens: 0,
          outputTokens: 0,
          costUSD: 0,
          estimatedCostUSD: 0,
          sessions: 0
        };
        projectMap.set(rawName, projectEntry);
      }
      const jsonlFiles = await this.getJsonlFiles(projectPath);
      for (const jsonlFile of jsonlFiles) {
        const filePath = import_node_path3.default.join(projectPath, jsonlFile);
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
        if (summary.startedAt) {
          const date = summary.startedAt.slice(0, 10);
          let daily2 = dailyMap.get(date);
          if (!daily2) {
            daily2 = {
              date,
              inputTokens: 0,
              outputTokens: 0,
              cacheReadTokens: 0,
              costUSD: 0,
              estimatedCostUSD: 0,
              sessions: 0
            };
            dailyMap.set(date, daily2);
          }
          daily2.inputTokens += summary.inputTokens;
          daily2.outputTokens += summary.outputTokens;
          daily2.cacheReadTokens += summary.cacheReadTokens;
          daily2.costUSD += summary.costUSD;
          daily2.estimatedCostUSD += summary.estimatedCostUSD;
          daily2.sessions++;
          const hour = new Date(summary.startedAt).getHours();
          const hourlyKey = `${date}|${hour}`;
          let hourly2 = hourlyMap.get(hourlyKey);
          if (!hourly2) {
            hourly2 = { date, hour, costUSD: 0, estimatedCostUSD: 0, sessions: 0 };
            hourlyMap.set(hourlyKey, hourly2);
          }
          hourly2.costUSD += summary.costUSD;
          hourly2.estimatedCostUSD += summary.estimatedCostUSD;
          hourly2.sessions++;
        }
      }
    }
    totals.costUSD = Math.round(totals.costUSD * 1e4) / 1e4;
    totals.estimatedCostUSD = Math.round(totals.estimatedCostUSD * 1e4) / 1e4;
    const daily = Array.from(dailyMap.values()).sort(
      (a, b) => a.date.localeCompare(b.date)
    );
    const byProject = Array.from(projectMap.values()).filter((p) => p.sessions > 0).sort((a, b) => b.inputTokens + b.outputTokens - (a.inputTokens + a.outputTokens));
    const hourly = Array.from(hourlyMap.values()).sort(
      (a, b) => a.date === b.date ? a.hour - b.hour : a.date.localeCompare(b.date)
    );
    return { totals, daily, byProject, hourly };
  }
  /**
   * Get summaries for all sessions within a single project directory.
   * Much faster than getTokenAnalytics since it only scans one project.
   */
  async getProjectSessions(projectPath) {
    const results = [];
    const topLevelJsonl = await this.getJsonlFiles(projectPath);
    for (const jsonlFile of topLevelJsonl) {
      const filePath = import_node_path3.default.join(projectPath, jsonlFile);
      const summary = await this.summarizeSession(filePath);
      if (summary) {
        const sessionId = jsonlFile.replace(/\.jsonl$/, "");
        summary.sessionFile = sessionId;
        summary.subagents = await this.scanSubagents(projectPath, sessionId);
        results.push(summary);
      }
    }
    return results.sort((a, b) => {
      const tsA = a.startedAt ?? "";
      const tsB = b.startedAt ?? "";
      return tsB.localeCompare(tsA);
    });
  }
  /**
   * Flat, most-recent-first list of session summaries across every project —
   * powers the console's cross-project "recent sessions" list. Subagent
   * sub-sessions are intentionally excluded (they'd drown out top-level runs).
   */
  async getRecentSessions(opts) {
    const limit = opts?.limit ?? 30;
    const projectsDir = import_node_path3.default.join(this.claudeDir, "projects");
    const cutoff = opts?.days ? new Date(Date.now() - opts.days * 864e5).toISOString() : void 0;
    let projectDirs;
    try {
      projectDirs = await import_promises3.default.readdir(projectsDir);
    } catch {
      return [];
    }
    const entries = [];
    for (const rawName of projectDirs) {
      const projectPath = import_node_path3.default.join(projectsDir, rawName);
      const stat = await import_promises3.default.stat(projectPath).catch(() => null);
      if (!stat?.isDirectory()) continue;
      const jsonlFiles = await this.getJsonlFiles(projectPath);
      let projectName;
      const projectSummaries = [];
      for (const jsonlFile of jsonlFiles) {
        const filePath = import_node_path3.default.join(projectPath, jsonlFile);
        const summary = await this.summarizeSession(filePath, cutoff);
        if (!summary) continue;
        if (!projectName && summary.cwd) projectName = this.leafName(summary.cwd);
        projectSummaries.push({ jsonlFile, summary });
      }
      if (!projectName) projectName = this.decodeProjectName(rawName);
      for (const { jsonlFile, summary } of projectSummaries) {
        entries.push({
          ...summary,
          sessionFile: jsonlFile.replace(/\.jsonl$/, ""),
          project: projectName,
          projectRawName: rawName,
          projectPath
        });
      }
    }
    entries.sort((a, b) => (b.startedAt ?? "").localeCompare(a.startedAt ?? ""));
    return entries.slice(0, limit);
  }
  async scanSubagents(projectPath, sessionId) {
    const subagentsDir = import_node_path3.default.join(projectPath, sessionId, "subagents");
    const subagents = [];
    const jsonlFiles = await this.getJsonlFiles(subagentsDir);
    for (const jsonlFile of jsonlFiles) {
      const agentId = jsonlFile.replace(/\.jsonl$/, "");
      const metaPath = import_node_path3.default.join(subagentsDir, `${agentId}.meta.json`);
      const meta = await this.readJson(metaPath);
      const filePath = import_node_path3.default.join(subagentsDir, jsonlFile);
      const summary = await this.summarizeSession(filePath);
      subagents.push({
        id: agentId,
        agentType: meta?.agentType ?? "unknown",
        description: meta?.description ?? "",
        sessionFile: `${sessionId}/subagents/${jsonlFile.replace(/\.jsonl$/, "")}`,
        inputTokens: summary?.inputTokens ?? 0,
        outputTokens: summary?.outputTokens ?? 0,
        costUSD: summary?.costUSD ?? 0,
        messageCount: summary?.messageCount ?? 0,
        durationMinutes: summary?.durationMinutes ?? 0,
        startedAt: summary?.startedAt
      });
    }
    return subagents.sort((a, b) => {
      const tsA = a.startedAt ?? "";
      const tsB = b.startedAt ?? "";
      return tsA.localeCompare(tsB);
    });
  }
  async readJson(filePath) {
    try {
      const content = await import_promises3.default.readFile(filePath, "utf-8");
      return JSON.parse(content);
    } catch {
      return null;
    }
  }
  // ---- Private helpers ----
  async readJsonlLines(filePath) {
    const results = [];
    try {
      const stream = (0, import_node_fs2.createReadStream)(filePath, "utf-8");
      const rl = import_node_readline2.default.createInterface({ input: stream });
      for await (const line of rl) {
        if (!line.trim()) continue;
        try {
          results.push(JSON.parse(line));
        } catch {
        }
      }
    } catch {
    }
    return results;
  }
  classifyEntry(entry, timestamp, usage, toolNameById) {
    const messages = [];
    if (entry.type === "system") {
      messages.push({
        type: "system",
        timestamp,
        content: typeof entry.message === "string" ? entry.message : JSON.stringify(entry.message),
        usage,
        costUSD: entry.costUSD
      });
      return messages;
    }
    if (entry.type === "user" || entry.message?.role === "user") {
      const contentBlocks = entry.message?.content;
      if (typeof contentBlocks === "string") {
        messages.push({
          type: "user",
          timestamp,
          content: contentBlocks,
          usage,
          costUSD: entry.costUSD
        });
        return messages;
      }
      if (Array.isArray(contentBlocks)) {
        for (const block of contentBlocks) {
          if (block.type === "text") {
            messages.push({
              type: "user",
              timestamp,
              content: block.text,
              usage,
              costUSD: entry.costUSD
            });
          } else if (block.type === "tool_result") {
            messages.push({
              type: "tool_result",
              timestamp,
              content: typeof block.content === "string" ? block.content : JSON.stringify(block.content ?? ""),
              toolName: toolNameById?.get(block.tool_use_id) ?? block.tool_use_id,
              toolResult: block.content
            });
          }
        }
        return messages;
      }
      messages.push({
        type: "user",
        timestamp,
        content: JSON.stringify(contentBlocks ?? entry.message ?? ""),
        usage,
        costUSD: entry.costUSD
      });
      return messages;
    }
    if (entry.type === "assistant" || entry.role === "assistant") {
      const contentBlocks = entry.message?.content;
      if (typeof contentBlocks === "string") {
        messages.push({
          type: "assistant",
          timestamp,
          content: contentBlocks,
          usage,
          costUSD: entry.costUSD
        });
        return messages;
      }
      if (Array.isArray(contentBlocks)) {
        for (const block of contentBlocks) {
          if (block.type === "text") {
            messages.push({
              type: "assistant",
              timestamp,
              content: block.text,
              usage,
              costUSD: entry.costUSD
            });
          } else if (block.type === "thinking") {
            messages.push({
              type: "thinking",
              timestamp,
              content: block.thinking ?? "",
              usage,
              costUSD: entry.costUSD
            });
          } else if (block.type === "tool_use") {
            if (toolNameById && block.id) toolNameById.set(block.id, block.name);
            messages.push({
              type: "tool_call",
              timestamp,
              content: `Tool: ${block.name}`,
              toolName: block.name,
              toolInput: block.input
            });
          }
        }
        return messages;
      }
      messages.push({
        type: "assistant",
        timestamp,
        content: JSON.stringify(contentBlocks ?? ""),
        usage,
        costUSD: entry.costUSD
      });
      return messages;
    }
    if (entry.type === "tool_result") {
      messages.push({
        type: "tool_result",
        timestamp,
        content: typeof entry.content === "string" ? entry.content : JSON.stringify(entry.content ?? ""),
        toolName: toolNameById?.get(entry.tool_use_id) ?? entry.tool_use_id,
        toolResult: entry.content
      });
      return messages;
    }
    return messages;
  }
  detectPlanMode(entry) {
    const contentBlocks = entry.message?.content;
    if (!Array.isArray(contentBlocks)) return false;
    return contentBlocks.some(
      (block) => block.type === "tool_use" && (block.name === "EnterPlanMode" || block.name === "ExitPlanMode")
    );
  }
  async summarizeSession(filePath, cutoff) {
    let inputTokens = 0;
    let outputTokens = 0;
    let cacheReadTokens = 0;
    let cacheWriteTokens = 0;
    let costUSD = 0;
    let messageCount = 0;
    let firstTs;
    let lastTs;
    let hasPlan = false;
    let model;
    let cwd;
    const seenMessageIds = /* @__PURE__ */ new Set();
    try {
      const stream = (0, import_node_fs2.createReadStream)(filePath, "utf-8");
      const rl = import_node_readline2.default.createInterface({ input: stream });
      for await (const line of rl) {
        if (!line.trim()) continue;
        let entry;
        try {
          entry = JSON.parse(line);
        } catch {
          continue;
        }
        if (!cwd && typeof entry.cwd === "string") {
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
        if (!isDup && typeof entry.costUSD === "number") {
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
    const durationMinutes = firstTs && lastTs ? (new Date(lastTs).getTime() - new Date(firstTs).getTime()) / 6e4 : 0;
    const hasRealCost = costUSD > 0;
    const estimatedCostUSD = !hasRealCost && messageCount > 0 ? calculateCost({ inputTokens, outputTokens, cacheWriteTokens, cacheReadTokens }, model) : 0;
    return {
      sessionFile: import_node_path3.default.basename(filePath),
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      costUSD: Math.round(costUSD * 1e4) / 1e4,
      estimatedCostUSD,
      durationMinutes: Math.round(durationMinutes * 10) / 10,
      messageCount,
      hasPlan,
      model,
      subagents: [],
      startedAt: firstTs,
      endedAt: lastTs,
      cwd
    };
  }
  decodeProjectName(rawName) {
    const parts = rawName.replace(/^[Cc]--/, "").split("-");
    return parts[parts.length - 1] || rawName;
  }
  // Last path segment of a cwd, handling both Windows (\) and POSIX (/) separators.
  // Mirrors JsonParserService.leafName — the two services intentionally agree on
  // how a project's display name is derived so cross-referencing by name works.
  leafName(cwd) {
    const parts = cwd.split(/[\\/]/).filter(Boolean);
    return parts[parts.length - 1] || cwd;
  }
  // Identifies which JSONL lines are fragments of the same assistant turn, so
  // token/cost totals aren't counted once per fragment. Prefers message.id
  // (shared across every fragment of one turn); falls back to the line's own
  // uuid when message.id is absent (nothing to dedupe against, but still lets
  // us tell entries apart). Returns null only when neither is present.
  dedupKey(entry) {
    if (entry.message?.id) return `m:${entry.message.id}`;
    if (entry.uuid) return `u:${entry.uuid}`;
    return null;
  }
  async getJsonlFiles(dirPath) {
    try {
      const entries = await import_promises3.default.readdir(dirPath);
      return entries.filter((e) => e.endsWith(".jsonl"));
    } catch {
      return [];
    }
  }
  emptyAnalytics() {
    return {
      totals: {
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costUSD: 0,
        estimatedCostUSD: 0,
        sessions: 0,
        messages: 0
      },
      daily: [],
      byProject: [],
      hourly: []
    };
  }
};

// apps/server/src/services/plan-service.ts
var import_promises4 = __toESM(require("node:fs/promises"));
var import_node_path4 = __toESM(require("node:path"));
var PlanService = class {
  claudeDir;
  constructor(claudeDir) {
    this.claudeDir = claudeDir;
  }
  async getPlans() {
    const plansDir = import_node_path4.default.join(this.claudeDir, "plans");
    let entries;
    try {
      entries = await import_promises4.default.readdir(plansDir);
    } catch {
      return [];
    }
    const plans = [];
    for (const fileName of entries) {
      if (!fileName.endsWith(".md")) continue;
      const filePath = import_node_path4.default.join(plansDir, fileName);
      try {
        const stat = await import_promises4.default.stat(filePath);
        const baseName = fileName.slice(0, -3);
        const displayName = baseName.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
        plans.push({
          fileName,
          displayName,
          modifiedAt: stat.mtimeMs,
          sizeBytes: stat.size
        });
      } catch {
      }
    }
    return plans.sort((a, b) => b.modifiedAt - a.modifiedAt);
  }
  async getPlanContent(fileName) {
    if (fileName.includes("..") || fileName.includes("/") || fileName.includes("\\")) {
      throw new Error("Invalid file name");
    }
    const filePath = import_node_path4.default.join(this.claudeDir, "plans", fileName);
    return import_promises4.default.readFile(filePath, "utf-8");
  }
};

// apps/server/src/services/search-service.ts
var import_promises5 = __toESM(require("node:fs/promises"));
var import_node_path5 = __toESM(require("node:path"));
var import_node_readline3 = __toESM(require("node:readline"));
var import_node_fs3 = require("node:fs");
var DEFAULT_LIMIT = 50;
var MIN_QUERY = 2;
var SNIPPET_RADIUS = 60;
var TITLE_MAX = 100;
var SearchService = class {
  claudeDir;
  constructor(claudeDir) {
    this.claudeDir = claudeDir;
  }
  async search(query, limit = DEFAULT_LIMIT) {
    const q = query.trim().toLowerCase();
    if (q.length < MIN_QUERY) return [];
    const results = [];
    await this.searchProjects(q, results, limit);
    if (results.length >= limit) return this.rank(results, limit);
    await this.searchPlans(q, results, limit);
    if (results.length >= limit) return this.rank(results, limit);
    await this.searchSessions(q, results, limit);
    return this.rank(results, limit);
  }
  rank(results, limit) {
    return results.sort((a, b) => b.timestamp - a.timestamp).slice(0, limit);
  }
  makeSnippet(text, matchIndex, queryLen) {
    const start2 = Math.max(0, matchIndex - SNIPPET_RADIUS);
    const end = Math.min(text.length, matchIndex + queryLen + SNIPPET_RADIUS);
    const prefix = start2 > 0 ? "\u2026" : "";
    const suffix = end < text.length ? "\u2026" : "";
    return (prefix + text.slice(start2, end).trim() + suffix).replace(/\s+/g, " ");
  }
  truncate(text, max) {
    if (text.length <= max) return text;
    return text.slice(0, max).trim() + "\u2026";
  }
  countOccurrences(haystack, needle) {
    const lower = haystack.toLowerCase();
    let count = 0;
    let idx = lower.indexOf(needle);
    while (idx >= 0) {
      count++;
      idx = lower.indexOf(needle, idx + needle.length);
    }
    return count;
  }
  async searchProjects(q, results, limit) {
    const projectsDir = import_node_path5.default.join(this.claudeDir, "projects");
    let dirs;
    try {
      dirs = await import_promises5.default.readdir(projectsDir);
    } catch {
      return;
    }
    for (const rawName of dirs) {
      if (results.length >= limit) return;
      const displayName = this.decodeProjectName(rawName);
      const idx = displayName.toLowerCase().indexOf(q);
      if (idx >= 0) {
        const stat = await import_promises5.default.stat(import_node_path5.default.join(projectsDir, rawName)).catch(() => null);
        results.push({
          type: "project",
          title: displayName,
          snippet: this.makeSnippet(displayName, idx, q.length),
          matchCount: 1,
          projectRawName: rawName,
          timestamp: stat?.mtimeMs ?? 0
        });
      }
    }
  }
  async searchPlans(q, results, limit) {
    const plansDir = import_node_path5.default.join(this.claudeDir, "plans");
    let files;
    try {
      files = await import_promises5.default.readdir(plansDir);
    } catch {
      return;
    }
    for (const fileName of files) {
      if (results.length >= limit) return;
      if (!fileName.endsWith(".md")) continue;
      const filePath = import_node_path5.default.join(plansDir, fileName);
      try {
        const content = await import_promises5.default.readFile(filePath, "utf-8");
        const count = this.countOccurrences(content, q);
        if (count > 0) {
          const stat = await import_promises5.default.stat(filePath);
          const firstIdx = content.toLowerCase().indexOf(q);
          results.push({
            type: "plan",
            title: this.planDisplayName(fileName),
            snippet: this.makeSnippet(content, firstIdx, q.length),
            matchCount: count,
            planFile: fileName,
            timestamp: stat.mtimeMs
          });
        }
      } catch {
      }
    }
  }
  async searchSessions(q, results, limit) {
    const projectsDir = import_node_path5.default.join(this.claudeDir, "projects");
    let projectDirs;
    try {
      projectDirs = await import_promises5.default.readdir(projectsDir);
    } catch {
      return;
    }
    for (const rawName of projectDirs) {
      if (results.length >= limit) return;
      const projectPath = import_node_path5.default.join(projectsDir, rawName);
      const stat = await import_promises5.default.stat(projectPath).catch(() => null);
      if (!stat?.isDirectory()) continue;
      const jsonlFiles = await this.getJsonlFiles(projectPath);
      for (const jsonlFile of jsonlFiles) {
        if (results.length >= limit) return;
        const filePath = import_node_path5.default.join(projectPath, jsonlFile);
        const result = await this.searchSessionFile(filePath, q, rawName, jsonlFile);
        if (result) results.push(result);
      }
    }
  }
  async searchSessionFile(filePath, q, projectRawName, jsonlFile) {
    let matchCount = 0;
    let bestMatch = null;
    let title = null;
    try {
      const stream = (0, import_node_fs3.createReadStream)(filePath, "utf-8");
      const rl = import_node_readline3.default.createInterface({ input: stream });
      for await (const line of rl) {
        if (!line.trim()) continue;
        let entry;
        try {
          entry = JSON.parse(line);
        } catch {
          continue;
        }
        if (!title) {
          title = this.extractSessionTitle(entry);
        }
        const texts = this.extractText(entry);
        const ts = entry.timestamp ?? "";
        for (const text of texts) {
          const count = this.countOccurrences(text, q);
          if (count > 0) {
            matchCount += count;
            const tsMs = ts ? new Date(ts).getTime() : 0;
            if (!bestMatch || tsMs > bestMatch.timestamp) {
              const firstIdx = text.toLowerCase().indexOf(q);
              bestMatch = { snippet: this.makeSnippet(text, firstIdx, q.length), timestamp: tsMs };
            }
          }
        }
      }
    } catch {
    }
    if (matchCount === 0 || !bestMatch) return null;
    return {
      type: "session",
      title: this.truncate(title ?? jsonlFile.replace(/\.jsonl$/, ""), TITLE_MAX),
      snippet: bestMatch.snippet,
      matchCount,
      projectRawName,
      sessionFile: jsonlFile.replace(/\.jsonl$/, ""),
      timestamp: bestMatch.timestamp
    };
  }
  extractSessionTitle(entry) {
    if (entry.type === "summary" && typeof entry.summary === "string") {
      return entry.summary;
    }
    if (entry.type === "user" || entry.message?.role === "user") {
      const content = entry.message?.content;
      if (typeof content === "string") return content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === "text" && typeof block.text === "string") return block.text;
        }
      }
    }
    return null;
  }
  extractText(entry) {
    const texts = [];
    const content = entry.message?.content;
    if (typeof content === "string") {
      texts.push(content);
    } else if (Array.isArray(content)) {
      for (const block of content) {
        if (block.type === "text" && typeof block.text === "string") texts.push(block.text);
        else if (block.type === "thinking" && typeof block.thinking === "string") texts.push(block.thinking);
      }
    }
    return texts;
  }
  decodeProjectName(rawName) {
    const parts = rawName.replace(/^[Cc]--/, "").split("-");
    return parts[parts.length - 1] || rawName;
  }
  planDisplayName(fileName) {
    return fileName.slice(0, -3).split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  }
  async getJsonlFiles(dirPath) {
    try {
      const entries = await import_promises5.default.readdir(dirPath);
      return entries.filter((e) => e.endsWith(".jsonl"));
    } catch {
      return [];
    }
  }
};

// apps/server/src/main.ts
var BodyTooLargeError = class extends Error {
};
var MAX_BODY_BYTES = 1024 * 1024;
function createHandlers(claudeDir) {
  const fsService = new FileSystemService(claudeDir);
  const jsonParser = new JsonParserService(claudeDir);
  const sessionParser = new SessionParserService(claudeDir);
  const planService = new PlanService(claudeDir);
  const searchService = new SearchService(claudeDir);
  return {
    "get-projects": () => jsonParser.getProjects((dir) => fsService.getDirectorySize(dir)),
    "get-stats": () => jsonParser.getStats(),
    "get-settings": () => jsonParser.getSettings(),
    "get-session-detail": async (args) => {
      const projectPath = args?.["projectPath"];
      const sessionFile = args?.["sessionFile"];
      if (!projectPath || !sessionFile) return null;
      const { messages, summary } = await sessionParser.getSessionDetail(projectPath, sessionFile);
      return {
        sessionId: sessionFile.replace(".jsonl", ""),
        projectName: "",
        ...summary,
        messages
      };
    },
    "get-project-sessions": async (args) => {
      const projectPath = args?.["projectPath"];
      return projectPath ? sessionParser.getProjectSessions(projectPath) : [];
    },
    "get-token-analytics": async (args) => sessionParser.getTokenAnalytics(args?.["days"]),
    "get-recent-sessions": async (args) => sessionParser.getRecentSessions(
      args
    ),
    "get-plans": () => planService.getPlans(),
    "get-plan-content": async (args) => {
      const planFile = args?.["planFile"];
      if (!planFile) return null;
      try {
        return { content: await planService.getPlanContent(planFile) };
      } catch {
        return null;
      }
    },
    "get-claude-dir": () => ({ path: claudeDir }),
    "search": async (args) => searchService.search(
      args?.["query"] ?? "",
      args?.["limit"]
    )
  };
}
var MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json"
};
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        reject(new BodyTooLargeError());
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(payload);
}
function serveStatic(res, staticDir, urlPath) {
  const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const root = import_node_path6.default.resolve(staticDir);
  const filePath = import_node_path6.default.resolve(root, rel);
  if (filePath !== root && !filePath.startsWith(root + import_node_path6.default.sep)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  import_node_fs4.default.readFile(filePath, (err, buf) => {
    if (err) {
      if (import_node_path6.default.extname(rel)) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      import_node_fs4.default.readFile(import_node_path6.default.join(root, "index.html"), (e2, html) => {
        if (e2) {
          res.writeHead(404);
          res.end("Not found");
          return;
        }
        res.writeHead(200, { "content-type": MIME[".html"] });
        res.end(html);
      });
      return;
    }
    res.writeHead(200, { "content-type": MIME[import_node_path6.default.extname(filePath)] ?? "application/octet-stream" });
    res.end(buf);
  });
}
function createServer(claudeDir = import_node_path6.default.join(import_node_os2.default.homedir(), ".claude"), staticDir = import_node_path6.default.join(__dirname, "claude-inspector")) {
  const handlers = createHandlers(claudeDir);
  return import_node_http.default.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      const channel = url.pathname.slice("/api/".length);
      const handler = handlers[channel];
      if (!handler) {
        sendJson(res, 400, { error: `Unknown channel: ${channel}` });
        return;
      }
      let parsed;
      try {
        const raw = await readBody(req);
        parsed = raw ? JSON.parse(raw) : {};
      } catch (err) {
        if (err instanceof BodyTooLargeError) {
          sendJson(res, 413, { error: "Request body too large" });
          return;
        }
        sendJson(res, 400, { error: "Invalid JSON body" });
        return;
      }
      try {
        const result = await handler(parsed.args);
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, 500, { error: err instanceof Error ? err.message : "Unknown error" });
      }
      return;
    }
    serveStatic(res, staticDir, url.pathname);
  });
}
function start(opts = {}) {
  const server = createServer(opts.claudeDir, opts.staticDir);
  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(opts.port ?? 0, "127.0.0.1", () => {
      const port = server.address().port;
      resolve({ url: `http://localhost:${port}`, server });
    });
  });
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  createHandlers,
  createServer,
  start
});
//# sourceMappingURL=main.js.map
