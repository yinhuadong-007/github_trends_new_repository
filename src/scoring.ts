import { RankedRepository, RepoScore, RepoSnapshot, ScoringConfig } from './types.js';

function normalize(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  if (max === min) {
    return value === 0 ? 0 : 1;
  }
  return (value - min) / (max - min);
}

function buildSnapshotMap(repos: RepoSnapshot[]): Map<string, RepoSnapshot> {
  return new Map(repos.map((repo) => [repo.fullName, repo]));
}

export function computeTopRepositories(
  currentSnapshots: RepoSnapshot[],
  previousSnapshots: RepoSnapshot[],
  scoring: ScoringConfig,
  limit = 20
): RankedRepository[] {
  const previousMap = buildSnapshotMap(previousSnapshots);
  const scored: RepoScore[] = [];

  for (const current of currentSnapshots) {
    const previous = previousMap.get(current.fullName);
    if (!previous) {
      continue;
    }

    const previousStars = previous.stargazersCount;
    const delta = current.stargazersCount - previousStars;
    const growthRate = previousStars > 0 ? delta / previousStars : 0;

    scored.push({
      ...current,
      previousStargazersCount: previousStars,
      delta,
      growthRate,
      score: 0
    });
  }

  if (scored.length === 0) {
    return [];
  }

  const deltas = scored.map((item) => item.delta);
  const growthRates = scored.map((item) => item.growthRate);
  const minDelta = Math.min(...deltas);
  const maxDelta = Math.max(...deltas);
  const minGrowthRate = Math.min(...growthRates);
  const maxGrowthRate = Math.max(...growthRates);

  for (const item of scored) {
    const normalizedDelta = normalize(item.delta, minDelta, maxDelta);
    const normalizedGrowthRate = normalize(item.growthRate, minGrowthRate, maxGrowthRate);
    item.score =
      normalizedGrowthRate * scoring.growthRateWeight +
      normalizedDelta * scoring.absoluteDeltaWeight;
  }

  return scored
    .sort((a, b) => {
      const scoreDiff = b.score - a.score;
      if (scoreDiff !== 0) {
        return scoreDiff;
      }
      if (b.delta !== a.delta) {
        return b.delta - a.delta;
      }
      if (b.stargazersCount !== a.stargazersCount) {
        return b.stargazersCount - a.stargazersCount;
      }
      return a.fullName.localeCompare(b.fullName);
    })
    .slice(0, limit);
}
