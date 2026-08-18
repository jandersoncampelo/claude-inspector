import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { createReadStream } from 'node:fs';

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

const DEFAULT_LIMIT = 50;
const MIN_QUERY = 2;
const SNIPPET_RADIUS = 60;
const TITLE_MAX = 100;

export class SearchService {
  private claudeDir: string;

  constructor(claudeDir: string) {
    this.claudeDir = claudeDir;
  }

  async search(query: string, limit: number = DEFAULT_LIMIT): Promise<SearchResult[]> {
    const q = query.trim().toLowerCase();
    if (q.length < MIN_QUERY) return [];

    const results: SearchResult[] = [];
    await this.searchProjects(q, results, limit);
    if (results.length >= limit) return this.rank(results, limit);
    await this.searchPlans(q, results, limit);
    if (results.length >= limit) return this.rank(results, limit);
    await this.searchSessions(q, results, limit);
    return this.rank(results, limit);
  }

  private rank(results: SearchResult[], limit: number): SearchResult[] {
    return results.sort((a, b) => b.timestamp - a.timestamp).slice(0, limit);
  }

  private makeSnippet(text: string, matchIndex: number, queryLen: number): string {
    const start = Math.max(0, matchIndex - SNIPPET_RADIUS);
    const end = Math.min(text.length, matchIndex + queryLen + SNIPPET_RADIUS);
    const prefix = start > 0 ? '…' : '';
    const suffix = end < text.length ? '…' : '';
    return (prefix + text.slice(start, end).trim() + suffix).replace(/\s+/g, ' ');
  }

  private truncate(text: string, max: number): string {
    if (text.length <= max) return text;
    return text.slice(0, max).trim() + '…';
  }

  private countOccurrences(haystack: string, needle: string): number {
    const lower = haystack.toLowerCase();
    let count = 0;
    let idx = lower.indexOf(needle);
    while (idx >= 0) {
      count++;
      idx = lower.indexOf(needle, idx + needle.length);
    }
    return count;
  }

  private async searchProjects(q: string, results: SearchResult[], limit: number): Promise<void> {
    const projectsDir = path.join(this.claudeDir, 'projects');
    let dirs: string[];
    try { dirs = await fs.readdir(projectsDir); } catch { return; }

    for (const rawName of dirs) {
      if (results.length >= limit) return;
      const displayName = this.decodeProjectName(rawName);
      const idx = displayName.toLowerCase().indexOf(q);
      if (idx >= 0) {
        const stat = await fs.stat(path.join(projectsDir, rawName)).catch(() => null);
        results.push({
          type: 'project',
          title: displayName,
          snippet: this.makeSnippet(displayName, idx, q.length),
          matchCount: 1,
          projectRawName: rawName,
          timestamp: stat?.mtimeMs ?? 0,
        });
      }
    }
  }

  private async searchPlans(q: string, results: SearchResult[], limit: number): Promise<void> {
    const plansDir = path.join(this.claudeDir, 'plans');
    let files: string[];
    try { files = await fs.readdir(plansDir); } catch { return; }

    for (const fileName of files) {
      if (results.length >= limit) return;
      if (!fileName.endsWith('.md')) continue;
      const filePath = path.join(plansDir, fileName);
      try {
        const content = await fs.readFile(filePath, 'utf-8');
        const count = this.countOccurrences(content, q);
        if (count > 0) {
          const stat = await fs.stat(filePath);
          const firstIdx = content.toLowerCase().indexOf(q);
          results.push({
            type: 'plan',
            title: this.planDisplayName(fileName),
            snippet: this.makeSnippet(content, firstIdx, q.length),
            matchCount: count,
            planFile: fileName,
            timestamp: stat.mtimeMs,
          });
        }
      } catch { /* skip unreadable */ }
    }
  }

  private async searchSessions(q: string, results: SearchResult[], limit: number): Promise<void> {
    const projectsDir = path.join(this.claudeDir, 'projects');
    let projectDirs: string[];
    try { projectDirs = await fs.readdir(projectsDir); } catch { return; }

    for (const rawName of projectDirs) {
      if (results.length >= limit) return;
      const projectPath = path.join(projectsDir, rawName);
      const stat = await fs.stat(projectPath).catch(() => null);
      if (!stat?.isDirectory()) continue;

      const jsonlFiles = await this.getJsonlFiles(projectPath);
      for (const jsonlFile of jsonlFiles) {
        if (results.length >= limit) return;
        const filePath = path.join(projectPath, jsonlFile);
        const result = await this.searchSessionFile(filePath, q, rawName, jsonlFile);
        if (result) results.push(result);
      }
    }
  }

  private async searchSessionFile(
    filePath: string, q: string, projectRawName: string, jsonlFile: string
  ): Promise<SearchResult | null> {
    let matchCount = 0;
    let bestMatch: { snippet: string; timestamp: number } | null = null;
    let title: string | null = null;

    try {
      const stream = createReadStream(filePath, 'utf-8');
      const rl = readline.createInterface({ input: stream });
      for await (const line of rl) {
        if (!line.trim()) continue;
        let entry: Record<string, any>;
        try { entry = JSON.parse(line); } catch { continue; }

        if (!title) {
          title = this.extractSessionTitle(entry);
        }

        const texts = this.extractText(entry);
        const ts = entry.timestamp ?? '';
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
    } catch { /* skip unreadable */ }

    if (matchCount === 0 || !bestMatch) return null;
    return {
      type: 'session',
      title: this.truncate(title ?? jsonlFile.replace(/\.jsonl$/, ''), TITLE_MAX),
      snippet: bestMatch.snippet,
      matchCount,
      projectRawName,
      sessionFile: jsonlFile.replace(/\.jsonl$/, ''),
      timestamp: bestMatch.timestamp,
    };
  }

  private extractSessionTitle(entry: Record<string, any>): string | null {
    if (entry.type === 'summary' && typeof entry.summary === 'string') {
      return entry.summary;
    }
    if (entry.type === 'user' || entry.message?.role === 'user') {
      const content = entry.message?.content;
      if (typeof content === 'string') return content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === 'text' && typeof block.text === 'string') return block.text;
        }
      }
    }
    return null;
  }

  private extractText(entry: Record<string, any>): string[] {
    const texts: string[] = [];
    const content = entry.message?.content;
    if (typeof content === 'string') {
      texts.push(content);
    } else if (Array.isArray(content)) {
      for (const block of content) {
        if (block.type === 'text' && typeof block.text === 'string') texts.push(block.text);
        else if (block.type === 'thinking' && typeof block.thinking === 'string') texts.push(block.thinking);
      }
    }
    return texts;
  }

  private decodeProjectName(rawName: string): string {
    const parts = rawName.replace(/^[Cc]--/, '').split('-');
    return parts[parts.length - 1] || rawName;
  }

  private planDisplayName(fileName: string): string {
    return fileName.slice(0, -3).split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  private async getJsonlFiles(dirPath: string): Promise<string[]> {
    try {
      const entries = await fs.readdir(dirPath);
      return entries.filter((e) => e.endsWith('.jsonl'));
    } catch { return []; }
  }
}
