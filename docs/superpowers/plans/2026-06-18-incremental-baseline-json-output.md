# Incremental Baseline JSON Output Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove ranking output, keep per-keyword two-page baseline comparison, and write each run to a timestamped JSON file for later inspection.

**Architecture:** The search layer will keep fetching only the first two pages for each keyword, but it will now return only repositories that are new relative to the keyword's stored baseline. The pipeline will stop computing day-over-day rankings and instead persist baseline snapshots in SQLite, then write a timestamped run report JSON containing the run metadata, fetched repositories, skipped keywords, and errors.

**Tech Stack:** TypeScript, Node.js `sqlite`, Vitest, existing OpenCLI browser flow

---

### Task 1: Add tests for keyword baseline incrementality and timestamped JSON output

**Files:**
- Modify: `tests/github.test.ts`
- Modify: `tests/pipeline.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
it('returns only repos new to the keyword baseline after the first run', async () => {
  // first run: baseline only, no emitted repos
  // second run: only repos absent from the stored keyword baseline are returned
});
```

```ts
it('writes run output to a timestamped json file and excludes ranking fields', async () => {
  // assert output path matches output/YYYY-MM-DD-HH-mm-ss.json
  // assert JSON contains timestamped run metadata and repositories, not rankings
});
```

- [ ] **Step 2: Run the targeted tests to verify they fail**

Run: `npm test -- tests/github.test.ts tests/pipeline.test.ts`
Expected: failures because the new incremental baseline and timestamped output behavior do not exist yet.

### Task 2: Update the GitHub collection layer to enforce two-page baseline comparison

**Files:**
- Modify: `src/github.ts`
- Modify: `src/types.ts`

- [ ] **Step 1: Write the minimal implementation**

```ts
const GITHUB_SEARCH_MAX_PAGES = 2;
```

```ts
export interface CollectRepositoriesOptions {
  baselineRepositoryNames?: Set<string>;
}
```

```ts
// fetch only first two pages and filter out repositories already present in the baseline set
```

- [ ] **Step 2: Run the GitHub tests**

Run: `npm test -- tests/github.test.ts`
Expected: passes after the baseline comparison logic is added.

### Task 3: Replace ranking pipeline output with timestamped JSON run reports

**Files:**
- Modify: `src/pipeline.ts`
- Modify: `src/db.ts`
- Modify: `src/types.ts`
- Modify: `src/notify.ts`
- Modify: `src/config.ts` if needed for output defaults

- [ ] **Step 1: Remove ranking computation and previous-day comparison from the pipeline**

```ts
// delete computeTopRepositories usage
// stop reading previous run date for ranking
// write output files named by date + time
```

- [ ] **Step 2: Persist keyword baselines and write timestamped JSON reports**

```ts
// store first two-page snapshots as the baseline
// serialize runDate, runTimestamp, rootTerms, repositories, errors, and skippedKeywords
```

- [ ] **Step 3: Run the pipeline tests**

Run: `npm test -- tests/pipeline.test.ts`
Expected: passes and confirms first run is baseline-only, second run outputs only newly discovered repositories.

### Task 4: Update docs and verify the full project

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Update the workflow description**

```md
<!-- remove ranking language -->
<!-- document timestamped output path -->
<!-- document first-run baseline behavior -->
```

- [ ] **Step 2: Run the full validation suite**

Run: `npm test`
Run: `npm run check`
Expected: all tests pass and TypeScript checks are clean.

