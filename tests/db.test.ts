import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { TrendDatabase } from '../src/db.js';

describe('TrendDatabase', () => {
  it('stores snapshots and rankings in sqlite', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'github-trending-'));
    const dbPath = path.join(dir, 'trend.sqlite');
    const db = await TrendDatabase.open(dbPath);

    db.insertSnapshots('2026-06-15', [
      {
        snapshotDate: '2026-06-15',
        fullName: 'a/repo',
        link: 'https://github.com/a/repo',
        description: 'repo',
        createdAt: '2026-06-01T00:00:00Z',
        stargazersCount: 100,
        term: 'ai'
      }
    ]);

    db.insertSnapshots('2026-06-16', [
      {
        snapshotDate: '2026-06-16',
        fullName: 'a/repo',
        link: 'https://github.com/a/repo',
        description: 'repo',
        createdAt: '2026-06-01T00:00:00Z',
        stargazersCount: 130,
        term: 'ai'
      }
    ]);

    db.insertRankings('2026-06-16', [
      {
        snapshotDate: '2026-06-16',
        fullName: 'a/repo',
        link: 'https://github.com/a/repo',
        description: 'repo',
        createdAt: '2026-06-01T00:00:00Z',
        stargazersCount: 130,
        term: 'ai',
        previousStargazersCount: 100,
        delta: 30,
        growthRate: 0.3,
        score: 0.9
      }
    ]);

    expect(db.getLatestSnapshotDate()).toBe('2026-06-16');
    expect(db.getLatestSnapshotDateBefore('2026-06-16')).toBe('2026-06-15');
    expect(db.listSnapshotsByDate('2026-06-16')).toHaveLength(1);
    expect(db.listRankingsByRunDate('2026-06-16')).toHaveLength(1);
    expect(db.listRankingsByRunDate('2026-06-16')[0]).toMatchObject({
      fullName: 'a/repo',
      delta: 30,
      growthRate: 0.3,
      score: 0.9
    });

    db.close();
  });
});
