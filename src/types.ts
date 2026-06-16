export interface RootTermConfig {
  terms: string[];
}

export interface ScoringConfig {
  growthRateWeight: number;
  absoluteDeltaWeight: number;
}

export interface RepoSnapshot {
  snapshotDate: string;
  fullName: string;
  link: string;
  description: string | null;
  createdAt: string;
  stargazersCount: number;
  term: string;
}

export interface RepoScore extends RepoSnapshot {
  previousStargazersCount: number;
  delta: number;
  growthRate: number;
  score: number;
}

export interface RankedRepository extends RepoScore {}

export interface CollectRepositoriesOptions {
  fetchImpl?: typeof fetch;
  createdAfter: Date;
  perPage?: number;
  maxPages?: number;
  token?: string;
  baseUrl?: string;
  snapshotDate?: string;
  requestDelayMs?: number;
}

export interface RuntimeConfig {
  githubToken?: string;
  feishuWebhookUrl?: string;
  databasePath: string;
  outputPath: string;
  rootTermsPath: string;
  scoringPath: string;
}
