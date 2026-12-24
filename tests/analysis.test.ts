import { afterAll, describe, expect, it } from 'vitest';
import { analyze } from '../src/analyzers/index.js';
import type { Metadata } from '../src/analyzers/types.js';
import { scanRepository } from '../src/fs/repository.js';
import { gradeFor, scoreCategories } from '../src/scoring.js';
import { cleanup, fixture, healthy } from './helpers.js';

afterAll(cleanup);

const now = new Date('2026-06-01T00:00:00Z');
const metadata: Metadata = {
  available: true,
  archived: false,
  pushedAt: '2026-05-30T00:00:00Z',
  openIssues: 3,
  hasIssues: true,
  description: 'Demo',
  latestReleaseAt: '2026-04-01T00:00:00Z',
};
const all = {
  documentation: true,
  testing: true,
  cicd: true,
  dependencies: true,
  maintenance: true,
};
const unavailable: Metadata = { available: false, reason: 'no token' };

async function run(files: Record<string, string>, meta: Metadata = metadata, enabled = all) {
  const repo = await scanRepository(await fixture(files));
  return scoreCategories(await analyze({ repo, metadata: meta, now }, enabled));
}
const category = (result: Awaited<ReturnType<typeof run>>, id: string) =>
  result.categories.find((c) => c.id === id)!;
const check = (result: Awaited<ReturnType<typeof run>>, id: string) =>
  result.categories.flatMap((c) => c.checks).find((c) => c.id === id)!;

describe('analysis and scoring', () => {
  it('gives a complete repository 100', async () => {
    const result = await run(healthy);
    expect(
      result.categories
        .flatMap((c) => c.checks)
        .filter((c) => c.status === 'fail' || c.status === 'partial'),
    ).toEqual([]);
    expect(result.score).toBe(100);
  });

  it('scores an empty repository very low', async () => {
    const result = await run({}, unavailable);
    expect(result.score).toBeLessThan(10);
    expect(category(result, 'dependencies').score).toBeNull();
    expect(category(result, 'maintenance').score).toBeNull();
  });

  it('never awards 100 when something could not be checked', async () => {
    const result = await run(healthy, unavailable);
    expect(result.score).toBe(99);
    expect(check(result, 'maintenance.activity').status).toBe('unknown');
  });

  it('penalises a missing README and missing tests', async () => {
    const files = { ...healthy };
    delete files['README.md'];
    delete files['tests/index.test.ts'];
    const result = await run(files);
    expect(check(result, 'docs.readme').status).toBe('fail');
    expect(check(result, 'testing.files').status).toBe('fail');
  });

  it.each([
    [
      'python',
      { 'pyproject.toml': '[tool.pytest.ini_options]\n', 'tests/test_a.py': '' },
      'pytest',
    ],
    ['go', { 'go.mod': 'module x\n', 'a_test.go': 'package x\n' }, 'Go test'],
    [
      'rust',
      { 'Cargo.toml': '[package]\n', 'src/lib.rs': '#[cfg(test)]\nmod t {}\n' },
      'Cargo test',
    ],
    ['java', { 'pom.xml': '<a>junit</a>', 'src/test/java/ATest.java': '' }, 'JUnit'],
  ])('detects %s tests', async (_name, files, framework) => {
    const result = await run(files);
    expect(check(result, 'testing.files').status).toBe('pass');
    expect(check(result, 'testing.framework').detail).toContain(framework);
  });

  it('reports coverage only when a report exists', async () => {
    expect(check(await run(healthy), 'testing.coverage')).toBeUndefined();
    const result = await run({
      ...healthy,
      'coverage/coverage-summary.json': '{"total":{"lines":{"pct":81.5}}}',
    });
    expect(check(result, 'testing.coverage').detail).toContain('81.5%');
  });

  it('flags malformed and risky workflows', async () => {
    const broken = await run({ '.github/workflows/a.yml': 'on: [push\njobs: ][' });
    expect(check(broken, 'cicd.problems').detail).toContain('a.yml');
    const risky = await run({
      '.github/workflows/b.yml':
        'on: pull_request_target\npermissions: write-all\njobs:\n  x:\n    steps:\n      - uses: actions/checkout@v7\n        with:\n          ref: ${{ github.event.pull_request.head.sha }}\n',
    });
    expect(check(risky, 'cicd.problems').detail).toContain('pull_request_target');
    expect(check(risky, 'cicd.problems').detail).toContain('write-all');
  });

  it('requires permissions on every workflow and recognises other CI', async () => {
    const result = await run({
      '.github/workflows/a.yml': 'on: push\njobs:\n  x:\n    steps:\n      - run: echo\n',
    });
    expect(check(result, 'cicd.permissions').status).toBe('fail');
    expect(check(result, 'cicd.tests').status).toBe('fail');
    const gitlab = await run({ '.gitlab-ci.yml': 'test:\n  script: pytest\n' });
    expect(check(gitlab, 'cicd.workflows').status).toBe('partial');
    expect(check(gitlab, 'cicd.permissions')).toBeUndefined();
  });

  it('handles malformed manifests and missing lockfiles', async () => {
    const result = await run({ 'package.json': '{ nope' });
    expect(check(result, 'deps.parse').status).toBe('fail');
    const unlocked = await run({ 'package.json': '{"dependencies":{"a":"1"}}' });
    expect(check(unlocked, 'deps.lockfile').status).toBe('fail');
  });

  it('accepts a workspace lockfile for nested packages', async () => {
    const result = await run({
      'package.json': '{"dependencies":{"a":"1"}}',
      'packages/b/package.json': '{"dependencies":{"a":"1"}}',
      'yarn.lock': '',
    });
    expect(check(result, 'deps.lockfile').status).toBe('pass');
  });

  it('flags archived and stale repositories', async () => {
    const result = await run(healthy, {
      ...metadata,
      archived: true,
      pushedAt: '2020-01-01T00:00:00Z',
      latestReleaseAt: null,
    });
    expect(check(result, 'maintenance.archived').status).toBe('fail');
    expect(check(result, 'maintenance.activity').status).toBe('fail');
    expect(check(result, 'maintenance.release').status).toBe('fail');
  });

  it('marks releases unknown when they could not be read', async () => {
    const result = await run(healthy, { ...metadata, latestReleaseAt: undefined });
    expect(check(result, 'maintenance.release').status).toBe('unknown');
  });

  it('excludes disabled categories and normalises to 100', async () => {
    const result = await run(healthy, metadata, { ...all, testing: false, cicd: false });
    expect(result.categories.map((c) => c.id)).not.toContain('testing');
    expect(result.score).toBe(100);
  });

  it('normalises custom weights', () => {
    const make = (weight: number, status: 'pass' | 'fail') => ({
      id: 'testing' as const,
      title: 't',
      weight,
      checks: [{ id: 'a', title: 'a', points: 1, status, detail: '' }],
    });
    expect(scoreCategories([make(300, 'pass'), make(100, 'fail')]).score).toBe(75);
    expect(scoreCategories([]).score).toBe(0);
  });

  it.each([
    [100, 'A'],
    [90, 'A'],
    [89, 'B'],
    [70, 'C'],
    [60, 'D'],
    [59, 'F'],
  ])('grades %i as %s', (score, grade) => expect(gradeFor(score)).toBe(grade));
});
