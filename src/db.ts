import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { RepoScore, RepoSnapshot } from './types.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS repo_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_date TEXT NOT NULL,
  full_name TEXT NOT NULL,
  link TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL,
  stargazers_count INTEGER NOT NULL,
  term TEXT NOT NULL,
  UNIQUE(snapshot_date, full_name)
);

CREATE INDEX IF NOT EXISTS idx_repo_snapshots_date ON repo_snapshots(snapshot_date);
CREATE INDEX IF NOT EXISTS idx_repo_snapshots_full_name ON repo_snapshots(full_name);

CREATE TABLE IF NOT EXISTS keyword_baselines (
  term TEXT NOT NULL,
  full_name TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  PRIMARY KEY(term, full_name)
);

CREATE INDEX IF NOT EXISTS idx_keyword_baselines_term ON keyword_baselines(term);

CREATE TABLE IF NOT EXISTS repo_rankings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_date TEXT NOT NULL,
  full_name TEXT NOT NULL,
  link TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL,
  stargazers_count INTEGER NOT NULL,
  previous_stargazers_count INTEGER NOT NULL,
  delta INTEGER NOT NULL,
  growth_rate REAL NOT NULL,
  score REAL NOT NULL,
  term TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_repo_rankings_run_date ON repo_rankings(run_date);
`;

function rowToSnapshot(row: Record<string, unknown>): RepoSnapshot {
  return {
    snapshotDate: String(row.snapshot_date),
    fullName: String(row.full_name),
    link: String(row.link),
    description: row.description == null ? null : String(row.description),
    createdAt: String(row.created_at),
    stargazersCount: Number(row.stargazers_count),
    term: String(row.term)
  };
}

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

  insertSnapshots(snapshotDate: string, snapshots: RepoSnapshot[]) {
    const statement = this.db.prepare(
      `INSERT INTO repo_snapshots (snapshot_date, full_name, link, description, created_at, stargazers_count, term)
       VALUES (@snapshotDate, @fullName, @link, @description, @createdAt, @stargazersCount, @term)
       ON CONFLICT(snapshot_date, full_name) DO UPDATE SET
         link = excluded.link,
         description = excluded.description,
         created_at = excluded.created_at,
         stargazers_count = excluded.stargazers_count,
         term = excluded.term`
    );

    this.db.exec('BEGIN');
    try {
      for (const row of snapshots) {
        statement.run({
          snapshotDate,
          fullName: row.fullName,
          link: row.link,
          description: row.description,
          createdAt: row.createdAt,
          stargazersCount: row.stargazersCount,
          term: row.term
        });
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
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
       ON CONFLICT(term, full_name) DO NOTHING`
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

  insertRankings(runDate: string, rankings: RepoScore[]) {
    const statement = this.db.prepare(
      `INSERT INTO repo_rankings (
        run_date, full_name, link, description, created_at, stargazers_count,
        previous_stargazers_count, delta, growth_rate, score, term
      ) VALUES (
        @runDate, @fullName, @link, @description, @createdAt, @stargazersCount,
        @previousStargazersCount, @delta, @growthRate, @score, @term
      )`
    );

    this.db.exec('BEGIN');
    try {
      for (const row of rankings) {
        statement.run({
          runDate,
          fullName: row.fullName,
          link: row.link,
          description: row.description,
          createdAt: row.createdAt,
          stargazersCount: row.stargazersCount,
          previousStargazersCount: row.previousStargazersCount,
          delta: row.delta,
          growthRate: row.growthRate,
          score: row.score,
          term: row.term
        });
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  getLatestSnapshotDate(): string | null {
    const row = this.db.prepare(`SELECT snapshot_date FROM repo_snapshots ORDER BY snapshot_date DESC LIMIT 1`).get();
    return row ? String((row as Record<string, unknown>).snapshot_date) : null;
  }

  getLatestSnapshotDateBefore(snapshotDate: string): string | null {
    const row = this.db
      .prepare(
        `SELECT snapshot_date
         FROM repo_snapshots
         WHERE snapshot_date < ?
         GROUP BY snapshot_date
         ORDER BY snapshot_date DESC
         LIMIT 1`
      )
      .get(snapshotDate);
    return row ? String((row as Record<string, unknown>).snapshot_date) : null;
  }

  listSnapshotsByDate(snapshotDate: string): RepoSnapshot[] {
    const rows = this.db
      .prepare(`SELECT snapshot_date, full_name, link, description, created_at, stargazers_count, term FROM repo_snapshots WHERE snapshot_date = ?`)
      .all(snapshotDate) as Record<string, unknown>[];
    return rows.map(rowToSnapshot);
  }

  listRankingsByRunDate(runDate: string): RepoScore[] {
    const rows = this.db
      .prepare(
        `SELECT run_date, full_name, link, description, created_at, stargazers_count, previous_stargazers_count, delta, growth_rate, score, term
         FROM repo_rankings
         WHERE run_date = ?
         ORDER BY score DESC, delta DESC, stargazers_count DESC, full_name ASC`
      )
      .all(runDate) as Record<string, unknown>[];

    return rows.map((row) => ({
      snapshotDate: String(row.run_date),
      fullName: String(row.full_name),
      link: String(row.link),
      description: row.description == null ? null : String(row.description),
      createdAt: String(row.created_at),
      stargazersCount: Number(row.stargazers_count),
      term: String(row.term),
      previousStargazersCount: Number(row.previous_stargazers_count),
      delta: Number(row.delta),
      growthRate: Number(row.growth_rate),
      score: Number(row.score)
    }));
  }

  close() {
    this.db.close();
  }
}
