import { describe, expect, it } from 'vitest';
import { buildSearchArgs, collectRepositoriesFromSearch } from '../src/github.js';

describe('github search', () => {
  it('builds opencli arguments for a root term', () => {
    expect(buildSearchArgs('ai', 1000)).toEqual([
      'gh',
      'search',
      'repos',
      'ai',
      '--json',
      'fullName,url,description,createdAt,stargazersCount',
      '--limit',
      '1000',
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
    ]);
  });

  it('collects repositories from opencli output and filters repositories older than 30 days', async () => {
    const calls: Array<{ command: string; args: string[] }> = [];
    const commandRunner = {
      async run(command: string, args: string[]) {
        calls.push({ command, args });
        return {
          exitCode: 0,
          stderr: '',
          stdout: JSON.stringify([
            {
              fullName: 'a/keep-me',
              url: 'https://github.com/a/keep-me',
              stargazersCount: 100,
              description: 'keep',
              createdAt: '2026-06-01T00:00:00Z'
            },
            {
              fullName: 'a/drop-me',
              url: 'https://github.com/a/drop-me',
              stargazersCount: 50,
              description: 'drop',
              createdAt: '2026-04-01T00:00:00Z'
            }
          ])
        };
      }
    };

    const result = await collectRepositoriesFromSearch('ai', {
      commandRunner,
      createdAfter: new Date('2026-05-17T00:00:00Z'),
      snapshotDate: '2026-06-16',
      openCliCommand: 'opencli',
      searchLimit: 1000
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].command).toBe('opencli');
    expect(calls[0].args.slice(0, 4)).toEqual(['gh', 'search', 'repos', 'ai']);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      fullName: 'a/keep-me',
      link: 'https://github.com/a/keep-me',
      stargazersCount: 100,
      description: 'keep',
      createdAt: '2026-06-01T00:00:00Z',
      term: 'ai',
      snapshotDate: '2026-06-16'
    });
  });
});
