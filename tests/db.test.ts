import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { TrendDatabase } from '../src/db.js';

describe('TrendDatabase', () => {
  it('stores keyword baselines in sqlite', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'github-trending-'));
    const dbPath = path.join(dir, 'trend.sqlite');
    const db = await TrendDatabase.open(dbPath);

    expect(db.hasKeywordBaseline('ai')).toBe(false);
    db.insertKeywordBaselineNames('ai', ['a/repo', 'b/repo'], '2026-06-16-08-09-10');
    db.insertKeywordBaselineNames('ai', ['a/repo'], '2026-06-16-08-09-11');
    expect(db.hasKeywordBaseline('ai')).toBe(true);
    expect(db.listKeywordBaselineNames('ai')).toEqual(new Set(['a/repo', 'b/repo']));

    const rawDb = new DatabaseSync(dbPath);
    const row = rawDb
      .prepare(`SELECT recorded_at FROM keyword_baselines WHERE term = ? AND full_name = ?`)
      .get('ai', 'a/repo') as { recorded_at?: string } | undefined;
    expect(row?.recorded_at).toBe('2026-06-16-08-09-11');
    rawDb.close();

    db.close();
  });
});
