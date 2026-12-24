import { afterAll, describe, expect, it } from 'vitest';
import { analyze } from '../src/analyzers/index.js';
import { scanRepository } from '../src/fs/repository.js';
import { bestCaseScore, scoreCategories } from '../src/scoring.js';
import { cleanup, fixture } from './helpers.js';

afterAll(cleanup);

const enabled = {
  documentation: true,
  testing: true,
  cicd: true,
  dependencies: true,
  maintenance: true,
};

async function run(files: Record<string, string>, maxFiles?: number) {
  const repo = await scanRepository(await fixture(files), maxFiles ? { maxFiles } : {});
  const context = {
    repo,
    now: new Date(),
    metadata: { available: false as const, reason: 'offline' },
  };
  const results = await analyze(context, enabled);
  const scored = scoreCategories(results);
  const all = scored.categories.flatMap((c) => c.checks);
  return { ...scored, results, check: (id: string) => all.find((c) => c.id === id)! };
}
const workflow = (step: string) => ({
  '.github/workflows/a.yml': `on: push\njobs:\n  x:\n    steps:\n      - ${step}\n`,
});
const big = (unit: string) => unit.repeat(Math.ceil((500 * 1024) / unit.length));

describe('hostile input finishes quickly', () => {
  it.each([
    ['expressions', workflow(`run: "${big('${{ github.head_ref ')}"`)],
    ['build tool names', workflow(`run: "${big('mvn ')}"`)],
    ['go.mod newlines', { 'go.mod': big('\n') }],
    ['readme words', { 'README.md': big('install setup usage contribute ') }],
    ['readme hashes', { 'README.md': big('# \n') }],
    ['node test script', { 'package.json': JSON.stringify({ scripts: { test: big('node ') } }) }],
  ])('%s', async (_name, files) => {
    const started = Date.now();
    await run(files);
    expect(Date.now() - started).toBeLessThan(3000);
  });
});

describe('review findings', () => {
  it('survives odd value types in workflows', async () => {
    const result = await run(
      workflow('uses: a/b@v1\n        with:\n          ref: { toString: 1 }'),
    );
    expect(result.check('cicd.workflows').status).toBe('pass');
  });

  it('gives half the CI category for non-GitHub CI', async () => {
    const result = await run({ '.gitlab-ci.yml': 'x: 1\n' });
    expect(result.categories.find((c) => c.id === 'cicd')!.score).toBe(7.5);
  });

  it.each(['pip install pytest', 'npm i -D jest', 'echo "npm test"', '# npm test', 'npm ci'])(
    'does not count "%s" as running tests',
    async (command) => {
      const result = await run(workflow(`run: ${JSON.stringify(command)}`));
      expect(result.check('cicd.tests').status).toBe('fail');
    },
  );

  it.each([
    'npm test',
    'npm ci && npm run test',
    'poetry run pytest -q',
    'python -m pytest',
    './gradlew build',
    'CI=1 go test ./...',
    'npx vitest run',
  ])('counts "%s" as running tests', async (command) => {
    const result = await run(workflow(`run: ${JSON.stringify(command)}`));
    expect(result.check('cicd.tests').status).toBe('pass');
  });

  it('does not credit CI when no workflow parses', async () => {
    const result = await run({ '.github/workflows/a.yml': 'on: [push\n' });
    expect(result.check('cicd.workflows').status).toBe('fail');
  });

  it('flags pull_request_target merge ref checkouts', async () => {
    const result = await run({
      '.github/workflows/a.yml':
        'on: pull_request_target\njobs:\n  x:\n    steps:\n      - uses: actions/checkout@v7\n        with:\n          ref: refs/pull/${{ github.event.number }}/merge\n',
    });
    expect(result.check('cicd.problems').status).toBe('fail');
  });

  it('does not pass the junk check on a truncated scan', async () => {
    const result = await run({ a: '', b: '', c: '' }, 2);
    expect(result.check('structure.junk').status).toBe('unknown');
  });

  it('does not mistake code for a license or comments for headings', async () => {
    const result = await run({
      'license-checker.js': '',
      'README.md': '```sh\n# install\n# usage\n```\n',
    });
    expect(result.check('docs.license').status).toBe('fail');
    expect(result.check('docs.usage').status).toBe('fail');
  });

  it('ignores placeholder test scripts', async () => {
    const result = await run({ 'package.json': '{"scripts":{"test":"echo ok && exit 0"}}' });
    expect(result.check('testing.config').status).toBe('fail');
  });

  it('recognises setup.cfg pytest, tokio tests and unpinned markers', async () => {
    const python = await run({ 'setup.cfg': '[tool:pytest]\n' });
    expect(python.check('testing.config').status).toBe('pass');
    const rust = await run({ 'Cargo.toml': '', 'src/a.rs': '#[tokio::test]\nasync fn a() {}' });
    expect(rust.check('testing.files').status).toBe('pass');
    const pins = await run({ 'requirements.txt': 'a>=1; python_version=="3.9"\n' });
    expect(pins.check('deps.lockfile').status).toBe('fail');
  });

  it('computes the best score possible had the API answered', async () => {
    const result = await run({ 'README.md': 'x' });
    expect(bestCaseScore(result.results)).toBeGreaterThan(result.score);
  });
});
