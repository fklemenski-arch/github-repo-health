import { constants } from 'node:fs';
import { open, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';

/** Folders holding third-party or generated content that must not influence the score. */
const SKIPPED = new Set([
  '.git',
  'node_modules',
  'vendor',
  'dist',
  'build',
  'target',
  'out',
  '.venv',
  'venv',
  '__pycache__',
  '.next',
]);
const MAX_BYTES = 512 * 1024;

export interface Repository {
  /** Relative, forward-slash paths of regular files. Symlinks are never listed. */
  files: string[];
  truncated: boolean;
  /** Reads a listed file (first 512 KiB). Returns undefined for anything not listed. */
  read(relative: string): Promise<string | undefined>;
}

export async function scanRepository(
  directory: string,
  limits: { maxFiles?: number; maxDepth?: number } = {},
): Promise<Repository> {
  const { maxFiles = 20_000, maxDepth = 12 } = limits;
  const root = await realpath(directory);
  const files: string[] = [];
  let truncated = false;

  const queue: { relative: string; depth: number }[] = [{ relative: '', depth: 0 }];
  // Breadth first, so that root-level files are seen even when the limit is hit.
  for (let next = queue.shift(); next; next = queue.shift()) {
    let entries;
    try {
      entries = await readdir(path.join(root, next.relative), { withFileTypes: true });
    } catch {
      truncated = true;
      continue;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const entry of entries) {
      const relative = next.relative ? `${next.relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIPPED.has(entry.name)) continue;
        if (next.depth >= maxDepth) truncated = true;
        else queue.push({ relative, depth: next.depth + 1 });
      } else if (entry.isFile()) {
        if (files.length >= maxFiles) truncated = true;
        else files.push(relative);
      }
    }
  }

  const listed = new Set(files);
  return {
    files,
    truncated,
    async read(relative) {
      // Only paths found by the walk can be opened, which rules out traversal and symlinks.
      if (!listed.has(relative)) return undefined;
      let handle;
      try {
        const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0);
        handle = await open(path.join(root, relative), flags);
        const stats = await handle.stat();
        if (!stats.isFile()) return undefined;
        const buffer = Buffer.alloc(Math.min(stats.size, MAX_BYTES));
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
        return buffer.toString('utf8', 0, bytesRead);
      } catch {
        return undefined;
      } finally {
        await handle?.close();
      }
    },
  };
}
