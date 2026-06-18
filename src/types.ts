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
  createdAfter: Date;
  snapshotDate?: string;
  openCliCommand?: string;
  searchLimit?: number;
  commandRunner?: CommandRunner;
  baselineRepositoryNames?: Set<string>;
}

export interface CollectRepositoriesResult {
  repositories: RepoSnapshot[];
  totalFetched: number;
}

export interface TrendRunReport {
  runDate: string;
  runTimestamp: string;
  outputFile: string;
  rootTerms: string[];
  totalFetched: number;
  totalNewRepositories: number;
  repositories: RepoSnapshot[];
  seededTerms: string[];
  errors: string[];
}

export interface RuntimeConfig {
  openCliCommand: string;
  openCliSearchLimit: number;
  openCliSearchDelayMs: number;
  feishuWebhookUrl?: string;
  databasePath: string;
  outputPath: string;
  rootTermsPath: string;
  scoringPath: string;
}

export interface CommandResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface CommandRunner {
  run(command: string, args: string[]): Promise<CommandResult>;
}
