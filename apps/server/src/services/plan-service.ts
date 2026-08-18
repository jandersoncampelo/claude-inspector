import fs from 'node:fs/promises';
import path from 'node:path';

export interface PlanInfo {
  fileName: string;      // noble-wandering-rose.md
  displayName: string;   // Noble Wandering Rose
  modifiedAt: number;    // unix ms
  sizeBytes: number;
}

export class PlanService {
  private claudeDir: string;

  constructor(claudeDir: string) {
    this.claudeDir = claudeDir;
  }

  async getPlans(): Promise<PlanInfo[]> {
    const plansDir = path.join(this.claudeDir, 'plans');
    let entries: string[];

    try {
      entries = await fs.readdir(plansDir);
    } catch {
      return [];
    }

    const plans: PlanInfo[] = [];

    for (const fileName of entries) {
      if (!fileName.endsWith('.md')) continue;

      const filePath = path.join(plansDir, fileName);
      try {
        const stat = await fs.stat(filePath);
        const baseName = fileName.slice(0, -3); // strip .md
        const displayName = baseName
          .split('-')
          .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
          .join(' ');

        plans.push({
          fileName,
          displayName,
          modifiedAt: stat.mtimeMs,
          sizeBytes: stat.size,
        });
      } catch {
        // skip files we can't stat
      }
    }

    return plans.sort((a, b) => b.modifiedAt - a.modifiedAt);
  }

  async getPlanContent(fileName: string): Promise<string> {
    if (fileName.includes('..') || fileName.includes('/') || fileName.includes('\\')) {
      throw new Error('Invalid file name');
    }

    const filePath = path.join(this.claudeDir, 'plans', fileName);
    return fs.readFile(filePath, 'utf-8');
  }
}
