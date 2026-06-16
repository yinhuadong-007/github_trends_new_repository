import { describe, expect, it } from 'vitest';
import { buildSearchQuery, collectRepositoriesFromSearch } from '../src/github.js';

describe('github search', () => {
  it('builds a search query for a root term', () => {
    expect(buildSearchQuery('ai')).toBe('ai in:name,description,readme stars:>0 sort:stars-desc');
  });

  it('collects every page and filters repositories older than 30 days', async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url);

      if (/[?&]page=1(?:&|$)/.test(url)) {
        return new Response(
          JSON.stringify({
            items: [
              {
                html_url: 'https://github.com/a/keep-me',
                stargazers_count: 100,
                description: 'keep',
                created_at: '2026-06-01T00:00:00Z',
                full_name: 'a/keep-me'
              }
            ]
          }),
          {
            headers: {
              Link: '<https://api.github.com/search/repositories?q=ai&page=2>; rel="next"',
              'Content-Type': 'application/json'
            }
          }
        );
      }

      return new Response(
        JSON.stringify({
          items: [
            {
              html_url: 'https://github.com/a/drop-me',
              stargazers_count: 50,
              description: 'drop',
              created_at: '2026-04-01T00:00:00Z',
              full_name: 'a/drop-me'
            }
          ]
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    };

    const result = await collectRepositoriesFromSearch('ai', {
      fetchImpl,
      createdAfter: new Date('2026-05-17T00:00:00Z'),
      perPage: 1,
      maxPages: 10
    });

    expect(calls).toHaveLength(2);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      fullName: 'a/keep-me',
      link: 'https://github.com/a/keep-me',
      stargazersCount: 100,
      description: 'keep',
      createdAt: '2026-06-01T00:00:00Z',
      term: 'ai'
    });
  });
});
