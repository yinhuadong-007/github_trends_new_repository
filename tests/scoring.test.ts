import { describe, expect, it } from 'vitest';
import { computeTopRepositories } from '../src/scoring.js';

describe('scoring', () => {
  it('uses the previous day as the baseline and ranks by combined score', () => {
    const ranked = computeTopRepositories(
      [
        {
          snapshotDate: '2026-06-16',
          fullName: 'a/repo-one',
          link: 'https://github.com/a/repo-one',
          description: 'repo one',
          createdAt: '2026-06-01T00:00:00Z',
          term: 'ai',
          stargazersCount: 120
        },
        {
          snapshotDate: '2026-06-16',
          fullName: 'a/repo-two',
          link: 'https://github.com/a/repo-two',
          description: 'repo two',
          createdAt: '2026-06-02T00:00:00Z',
          term: 'llm',
          stargazersCount: 60
        }
      ],
      [
        {
          snapshotDate: '2026-06-15',
          fullName: 'a/repo-one',
          link: 'https://github.com/a/repo-one',
          description: 'repo one',
          createdAt: '2026-06-01T00:00:00Z',
          term: 'ai',
          stargazersCount: 100
        },
        {
          snapshotDate: '2026-06-15',
          fullName: 'a/repo-two',
          link: 'https://github.com/a/repo-two',
          description: 'repo two',
          createdAt: '2026-06-02T00:00:00Z',
          term: 'llm',
          stargazersCount: 55
        }
      ],
      { growthRateWeight: 0.6, absoluteDeltaWeight: 0.4 }
    );

    expect(ranked).toHaveLength(2);
    expect(ranked[0].fullName).toBe('a/repo-one');
    expect(ranked[0]).toMatchObject({
      delta: 20,
      growthRate: 0.2,
      snapshotDate: '2026-06-16'
    });
    expect(ranked[1].fullName).toBe('a/repo-two');
  });
});
