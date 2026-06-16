import { spawn } from 'node:child_process';
import { CommandRunner, CollectRepositoriesOptions, CommandResult, RepoSnapshot } from './types.js';

interface OpenCliGithubSearchItem {
  fullName?: string;
  url?: string;
  description?: string | null;
  createdAt?: string;
  stargazersCount?: number;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeGithubItem(item: OpenCliGithubSearchItem, term: string, snapshotDate: string): RepoSnapshot {
  if (!item.fullName || !item.url || !item.createdAt || typeof item.stargazersCount !== 'number') {
    throw new Error('opencli GitHub response item is missing required fields');
  }

  return {
    snapshotDate,
    fullName: item.fullName,
    link: item.url,
    description: item.description ?? null,
    createdAt: item.createdAt,
    stargazersCount: item.stargazersCount,
    term
  };
}

function extractJsonValue(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('opencli returned empty output');
  }

  const startIndex = trimmed.search(/[\[{]/);
  if (startIndex < 0) {
    throw new Error(`opencli returned non-JSON output: ${trimmed.slice(0, 120)}`);
  }

  const stack: string[] = [];
  let inString = false;
  let escaped = false;

  for (let i = startIndex; i < trimmed.length; i += 1) {
    const char = trimmed[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === '[' || char === '{') {
      stack.push(char);
      continue;
    }

    if (char === ']' || char === '}') {
      stack.pop();
      if (stack.length === 0) {
        return trimmed.slice(startIndex, i + 1);
      }
    }
  }

  throw new Error('opencli output did not contain a complete JSON value');
}

function createDefaultRunner(): CommandRunner {
  return {
    run(command: string, args: string[]) {
      return new Promise<CommandResult>((resolve, reject) => {
        if (process.platform === 'win32') {
          const commandLine = [
            command,
            ...args.map((arg) => (/[\s"]/g.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg))
          ].join(' ');
          const child = spawn('cmd.exe', ['/d', '/s', '/c', commandLine], {
            windowsHide: true,
            shell: false
          });

          let stdout = '';
          let stderr = '';

          child.stdout.setEncoding('utf8');
          child.stderr.setEncoding('utf8');

          child.stdout.on('data', (chunk) => {
            stdout += chunk;
          });

          child.stderr.on('data', (chunk) => {
            stderr += chunk;
          });

          child.on('error', reject);
          child.on('close', (code) => {
            resolve({
              stdout,
              stderr,
              exitCode: code ?? 1
            });
          });

          return;
        }

        const child = spawn(command, args, { windowsHide: true, shell: false });
        let stdout = '';
        let stderr = '';

        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');

        child.stdout.on('data', (chunk) => {
          stdout += chunk;
        });

        child.stderr.on('data', (chunk) => {
          stderr += chunk;
        });

        child.on('error', reject);
        child.on('close', (code) => {
          resolve({
            stdout,
            stderr,
            exitCode: code ?? 1
          });
        });
      });
    }
  };
}

export function buildSearchArgs(term: string, limit: number): string[] {
  const trimmed = term.trim();
  if (!trimmed) {
    throw new Error('Root term must not be empty');
  }

  return [
    'gh',
    'search',
    'repos',
    trimmed,
    '--json',
    'fullName,url,description,createdAt,stargazersCount',
    '--limit',
    String(limit),
    '--match',
    'name',
    '--match',
    'description',
    '--match',
    'readme',
    '--sort',
    'stars',
    '--order',
    'desc'
  ];
}

export async function collectRepositoriesFromSearch(
  term: string,
  options: CollectRepositoriesOptions
): Promise<RepoSnapshot[]> {
  const runner = options.commandRunner ?? createDefaultRunner();
  const command = options.openCliCommand ?? 'opencli';
  const limit = options.searchLimit ?? 1000;
  const snapshotDate = options.snapshotDate ?? new Date().toISOString().slice(0, 10);
  const cutoff = options.createdAfter.getTime();

  const result = await runner.run(command, buildSearchArgs(term, limit));
  if (result.exitCode !== 0) {
    const message = result.stderr.trim() || result.stdout.trim() || `exit code ${result.exitCode}`;
    throw new Error(`opencli search failed for "${term}" with ${message}`);
  }

  const jsonText = extractJsonValue(result.stdout);
  const payload = JSON.parse(jsonText) as unknown;
  const items = Array.isArray(payload) ? payload : [];
  const seen = new Set<string>();
  const repositories: RepoSnapshot[] = [];

  for (const item of items) {
    const repo = item as OpenCliGithubSearchItem;
    if (!repo.fullName || seen.has(repo.fullName)) {
      continue;
    }

    const createdAt = repo.createdAt ? new Date(repo.createdAt).getTime() : Number.NaN;
    if (!Number.isFinite(createdAt) || createdAt < cutoff) {
      continue;
    }

    seen.add(repo.fullName);
    repositories.push(normalizeGithubItem(repo, term, snapshotDate));
  }

  return repositories;
}
