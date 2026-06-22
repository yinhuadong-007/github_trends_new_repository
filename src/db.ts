import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { RepoSnapshot } from './types.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS keyword_baselines (
  term TEXT NOT NULL,
  full_name TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  PRIMARY KEY(term, full_name)
);

CREATE INDEX IF NOT EXISTS idx_keyword_baselines_term ON keyword_baselines(term);
`;

export class TrendDatabase {
  private readonly db: DatabaseSync;

  constructor(private readonly filePath: string) {
    this.db = new DatabaseSync(filePath);
    this.db.exec(SCHEMA);
  }

  static async open(filePath: string) {
    await mkdir(path.dirname(filePath), { recursive: true });
    return new TrendDatabase(filePath);
  }

  hasKeywordBaseline(term: string): boolean {
    const row = this.db
      .prepare(`SELECT 1 AS found FROM keyword_baselines WHERE term = ? LIMIT 1`)
      .get(term) as Record<string, unknown> | undefined;
    return Boolean(row);
  }

  listKeywordBaselineNames(term: string): Set<string> {
    const rows = this.db
      .prepare(`SELECT full_name FROM keyword_baselines WHERE term = ?`)
      .all(term) as Record<string, unknown>[];
    return new Set(rows.map((row) => String(row.full_name)));
  }

  insertKeywordBaselineNames(term: string, fullNames: string[], recordedAt: string) {
    if (fullNames.length === 0) {
      return;
    }

    const statement = this.db.prepare(
      `INSERT INTO keyword_baselines (term, full_name, recorded_at)
       VALUES (@term, @fullName, @recordedAt)
       ON CONFLICT(term, full_name) DO UPDATE SET
         recorded_at = excluded.recorded_at`
    );

    this.db.exec('BEGIN');
    try {
      for (const fullName of fullNames) {
        statement.run({
          term,
          fullName,
          recordedAt
        });
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  close() {
    this.db.close();
  }
}
