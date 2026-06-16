import { CollectRepositoriesOptions, RepoSnapshot } from './types.js';

interface GithubSearchItem {
  full_name?: string;
  html_url?: string;
  description?: string | null;
  created_at?: string;
  stargazers_count?: number;
}

function normalizeGithubItem(item: GithubSearchItem, term: string, snapshotDate: string): RepoSnapshot {
  if (!item.full_name || !item.html_url || !item.created_at || typeof item.stargazers_count !== 'number') {
    throw new Error('GitHub response item is missing required fields');
  }

  return {
    snapshotDate,
    fullName: item.full_name,
    link: item.html_url,
    description: item.description ?? null,
    createdAt: item.created_at,
    stargazersCount: item.stargazers_count,
    term
  };
}

function getNextLink(linkHeader: string | null): string | null {
  if (!linkHeader) {
    return null;
  }

  const parts = linkHeader.split(',');
  for (const part of parts) {
    const match = part.match(/<([^>]+)>;\s*rel="next"/);
    if (match) {
      return match[1];
    }
  }

  return null;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function buildSearchQuery(term: string): string {
  const trimmed = term.trim();
  if (!trimmed) {
    throw new Error('Root term must not be empty');
  }
  return `${trimmed} in:name,description,readme stars:>0 sort:stars-desc`;
}

export async function collectRepositoriesFromSearch(
  term: string,
  options: CollectRepositoriesOptions
): Promise<RepoSnapshot[]> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (!fetchImpl) {
    throw new Error('Fetch is not available in this runtime');
  }

  const perPage = options.perPage ?? 100;
  const maxPages = options.maxPages ?? 20;
  const requestDelayMs = options.requestDelayMs ?? 0;
  const snapshotDate = options.snapshotDate ?? new Date().toISOString().slice(0, 10);
  const cutoff = options.createdAfter.getTime();
  const seen = new Set<string>();
  const results: RepoSnapshot[] = [];
  let nextUrl: string | null = new URL(options.baseUrl ?? 'https://api.github.com/search/repositories').toString();
  let page = 1;

  while (nextUrl && page <= maxPages) {
    const url = new URL(nextUrl);
    url.searchParams.set('q', buildSearchQuery(term));
    url.searchParams.set('per_page', String(perPage));
    url.searchParams.set('page', String(page));

    const response = await fetchImpl(url.toString(), {
      headers: {
        Accept: 'application/vnd.github+json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {})
      }
    });

    if (!response.ok) {
      throw new Error(`GitHub search failed for "${term}" with ${response.status}`);
    }

    const payload = (await response.json()) as { items?: GithubSearchItem[] };
    const items = Array.isArray(payload.items) ? payload.items : [];

    for (const item of items) {
      if (!item.full_name || seen.has(item.full_name)) {
        continue;
      }
      const createdAt = item.created_at ? new Date(item.created_at).getTime() : Number.NaN;
      if (!Number.isFinite(createdAt) || createdAt < cutoff) {
        continue;
      }
      seen.add(item.full_name);
      results.push(normalizeGithubItem(item, term, snapshotDate));
    }

    const nextLink = getNextLink(response.headers.get('link'));
    if (!nextLink) {
      break;
    }

    nextUrl = nextLink;
    page += 1;

    if (requestDelayMs > 0) {
      await sleep(requestDelayMs);
    }
  }

  return results;
}
