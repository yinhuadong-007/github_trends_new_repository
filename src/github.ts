import { spawn } from 'node:child_process';
import path from 'node:path';
import { CommandRunner, CollectRepositoriesOptions, CollectRepositoriesResult, CommandResult, RepoSnapshot } from './types.js';

interface BrowserEvalEnvelope {
  data?: string;
  session?: string;
}

interface GithubSearchApiItem {
  full_name?: string;
  html_url?: string;
  description?: string | null;
  created_at?: string;
  stargazers_count?: number;
}

const BROWSER_SESSION_NAME = 'engineering';
const BROWSER_OPEN_WAIT_SECONDS = 2;
const GITHUB_SEARCH_PAGE_SIZE = 100;
const GITHUB_SEARCH_MAX_PAGES = 2;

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

function parseBrowserEvalOutput(stdout: string): unknown {
  const parsed = JSON.parse(extractJsonValue(stdout)) as unknown;
  if (parsed && typeof parsed === 'object') {
    const envelope = parsed as BrowserEvalEnvelope;
    if (typeof envelope.data === 'string') {
      const data = envelope.data.trim();
      if (data) {
        try {
          return JSON.parse(data);
        } catch {
          return data;
        }
      }
    }
  }

  return parsed;
}

function normalizeGithubUrl(url: string): string {
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }

  return `https://github.com${url.startsWith('/') ? url : `/${url}`}`;
}

function normalizeStarsCount(value: unknown): number {
  if (typeof value === 'number') {
    return value;
  }

  if (typeof value !== 'string') {
    return Number.NaN;
  }

  const trimmed = value.trim().toLowerCase();
  if (!trimmed) {
    return Number.NaN;
  }

  const multiplier = trimmed.endsWith('k')
    ? 1000
    : trimmed.endsWith('m')
      ? 1_000_000
      : 1;
  const numericPart = multiplier === 1 ? trimmed : trimmed.slice(0, -1);
  const parsed = Number(numericPart.replace(/,/g, ''));

  return Number.isFinite(parsed) ? Math.round(parsed * multiplier) : Number.NaN;
}

function quoteWindowsCommandArg(arg: string): string {
  return `"${arg.replace(/"/g, '""')}"`;
}

export function buildWindowsCommandLine(command: string, args: string[]): string {
  return [
    command,
    ...args.map((arg) => {
      if (/[\s"]/g.test(arg)) {
        return quoteWindowsCommandArg(arg);
      }

      return arg.replace(/\^/g, '^^').replace(/&/g, '^^^&');
    })
  ].join(' ');
}

export function resolveWindowsOpenCliInvocation(
  command: string,
  args: string[],
  env: { APPDATA?: string } = process.env
): { command: string; args: string[] } | null {
  const commandName = path.win32.basename(command).toLowerCase();
  if (!['opencli', 'opencli.cmd', 'opencli.ps1'].includes(commandName)) {
    return null;
  }

  const npmRoot = path.win32.dirname(command) === '.'
    ? env.APPDATA
      ? path.win32.join(env.APPDATA, 'npm')
      : null
    : path.win32.dirname(command);

  if (!npmRoot) {
    return null;
  }

  return {
    command: process.execPath,
    args: [
      path.win32.join(npmRoot, 'node_modules', '@jackwener', 'opencli', 'dist', 'src', 'main.js'),
      ...args
    ]
  };
}

function normalizeGithubItem(item: GithubSearchApiItem, term: string, snapshotDate: string): RepoSnapshot {
  if (!item.full_name || !item.html_url || !item.created_at || typeof item.stargazers_count !== 'number') {
    throw new Error('opencli GitHub response item is missing required fields');
  }

  return {
    snapshotDate,
    fullName: item.full_name,
    link: normalizeGithubUrl(item.html_url),
    description: item.description ?? null,
    createdAt: item.created_at,
    stargazersCount: item.stargazers_count,
    term
  };
}

function createDefaultRunner(): CommandRunner {
  return {
    run(command: string, args: string[]) {
      return new Promise<CommandResult>((resolve, reject) => {
        let child;
        if (process.platform === 'win32') {
          const invocation = resolveWindowsOpenCliInvocation(command, args);
          const childCommand = invocation?.command ?? 'cmd.exe';
          const childArgs = invocation?.args ?? ['/d', '/s', '/c', buildWindowsCommandLine(command, args)];
          child = spawn(childCommand, childArgs, {
            windowsHide: true,
            shell: false
          });
        } else {
          child = spawn(command, args, { windowsHide: true, shell: false });
        }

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

function buildSearchQuery(term: string, createdAfter: Date): string {
  const trimmed = term.trim();
  if (!trimmed) {
    throw new Error('Root term must not be empty');
  }

  return [
    trimmed,
    `created:>=${createdAfter.toISOString().slice(0, 10)}`
  ].join(' ');
}

function buildSearchUrl(term: string, createdAfter: Date, page: number): string {
  const searchParams = new URLSearchParams({
    q: buildSearchQuery(term, createdAfter),
    type: 'repositories',
    s: 'best-match',
    o: 'desc',
    p: String(page)
  });

  return `https://github.com/search?${searchParams.toString()}`;
}

function buildSearchApiUrl(term: string, createdAfter: Date, page: number): string {
  const searchParams = new URLSearchParams({
    q: buildSearchQuery(term, createdAfter),
    sort: 'stars',
    order: 'desc',
    per_page: String(GITHUB_SEARCH_PAGE_SIZE),
    page: String(page)
  });

  return `https://api.github.com/search/repositories?${searchParams.toString()}`;
}

async function runBrowserCommand(runner: CommandRunner, command: string, args: string[]): Promise<CommandResult> {
  const result = await runner.run(command, args);
  if (result.exitCode !== 0) {
    const message = result.stderr.trim() || result.stdout.trim() || `exit code ${result.exitCode}`;
    throw new Error(`opencli browser command failed with ${message}`);
  }

  return result;
}

function buildOpenBrowserArgs(url: string): string[] {
  return ['browser', BROWSER_SESSION_NAME, 'open', url];
}

function buildWaitBrowserArgs(seconds: number): string[] {
  return ['browser', BROWSER_SESSION_NAME, 'wait', 'time', String(seconds)];
}

function buildEvalBrowserArgs(url: string): string[] {
  const escapedUrl = url.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const githubToken = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  const headers = githubToken
    ? {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${githubToken}`,
        'X-GitHub-Api-Version': '2022-11-28'
      }
    : {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      };
  const script = `(async function(){ const response = await fetch('${escapedUrl}', { headers: ${JSON.stringify(headers)} }); if (!response.ok) { throw new Error(\`GitHub search API failed with \${response.status} \${response.statusText}\`); } const payload = await response.json(); return JSON.stringify(payload); })()`;
  return ['browser', BROWSER_SESSION_NAME, 'eval', script];
}

export async function collectRepositoriesFromSearch(
  term: string,
  options: CollectRepositoriesOptions
): Promise<CollectRepositoriesResult> {
  const runner = options.commandRunner ?? createDefaultRunner();
  const command = options.openCliCommand ?? 'opencli';
  const limit = options.searchLimit ?? GITHUB_SEARCH_PAGE_SIZE * GITHUB_SEARCH_MAX_PAGES;
  const snapshotDate = options.snapshotDate ?? new Date().toISOString().slice(0, 10);
  const cutoff = options.createdAfter.getTime();
  const repositories: RepoSnapshot[] = [];
  let totalFetched = 0;
  const seen = new Set<string>();
  const baselineRepositoryNames = options.baselineRepositoryNames ?? new Set<string>();

  await runBrowserCommand(runner, command, buildOpenBrowserArgs(buildSearchUrl(term, options.createdAfter, 1)));
  await runBrowserCommand(runner, command, buildWaitBrowserArgs(BROWSER_OPEN_WAIT_SECONDS));

  for (let page = 1; page <= GITHUB_SEARCH_MAX_PAGES && repositories.length < limit; page += 1) {
    const result = await runBrowserCommand(runner, command, buildEvalBrowserArgs(buildSearchApiUrl(term, options.createdAfter, page)));
    const payload = parseBrowserEvalOutput(result.stdout);
    const items = Array.isArray(payload)
      ? payload
      : Array.isArray((payload as { items?: unknown }).items)
        ? (payload as { items: unknown[] }).items
        : [];

    for (const item of items) {
      const repo = item as Record<string, unknown>;
      const fullName = typeof repo.full_name === 'string'
        ? repo.full_name
        : typeof repo.fullName === 'string'
          ? repo.fullName
          : '';
      const url = typeof repo.html_url === 'string'
        ? repo.html_url
        : typeof repo.url === 'string'
          ? repo.url
          : '';
      const createdAt = typeof repo.created_at === 'string'
        ? repo.created_at
        : typeof repo.createdAt === 'string'
          ? repo.createdAt
          : '';
      const description = typeof repo.description === 'string' ? repo.description : null;
      const stargazersCount = normalizeStarsCount(
        repo.stargazers_count ?? repo.stargazersCount
      );

      if (!fullName || !url || !createdAt || !Number.isFinite(stargazersCount) || seen.has(fullName)) {
        continue;
      }

      const createdAtTime = new Date(createdAt).getTime();
      if (!Number.isFinite(createdAtTime) || createdAtTime < cutoff) {
        continue;
      }

      seen.add(fullName);
      totalFetched += 1;
      if (baselineRepositoryNames.has(fullName)) {
        continue;
      }
      repositories.push(
        normalizeGithubItem(
          {
            full_name: fullName,
            html_url: url,
            description,
            created_at: createdAt,
            stargazers_count: stargazersCount
          },
          term,
          snapshotDate
        )
      );

      if (repositories.length >= limit) {
        break;
      }
    }
  }

  return {
    repositories,
    totalFetched
  };
}
