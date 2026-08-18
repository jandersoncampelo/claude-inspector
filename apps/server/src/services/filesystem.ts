import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

export class FileSystemService {
  private claudeDir: string;

  constructor(claudeDir?: string) {
    this.claudeDir = claudeDir ?? path.join(os.homedir(), '.claude');
  }

  async getDirectorySize(dirPath: string): Promise<number> {
    let total = 0;
    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          total += await this.getDirectorySize(fullPath);
        } else {
          const stat = await fs.stat(fullPath);
          total += stat.size;
        }
      }
    } catch {
      // Permission denied or broken symlink — skip
    }
    return total;
  }

  getClaudeDir(): string {
    return this.claudeDir;
  }
}
