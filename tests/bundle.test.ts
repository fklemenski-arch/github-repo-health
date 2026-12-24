import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, fixture, healthy } from './helpers.js';

const exec = promisify(execFile);
const bundle = path.resolve('dist/index.js');
const action = parse(await readFile('action.yml', 'utf8'));

afterAll(cleanup);

/** Runs the bundle the way a runner would, with no token and therefore no network. */
async function runAction(files: Record<string, string>, inputs: Record<string, string> = {}) {
  const workspace = await fixture(files);
  const runner = await fixture({ output: '', summary: '' });
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? '',
    GITHUB_WORKSPACE: workspace,
    GITHUB_REPOSITORY: 'owner/demo',
    GITHUB_OUTPUT: path.join(runner, 'output'),
    GITHUB_STEP_SUMMARY: path.join(runner, 'summary'),
    RUNNER_TEMP: runner,
  };
  for (const [name, value] of Object.entries(inputs)) env[`INPUT_${name.toUpperCase()}`] = value;
  const result = await exec(process.execPath, [bundle], { env }).then(
    (ok) => ({ code: 0, stdout: ok.stdout }),
    (error) => ({ code: error.code as number, stdout: error.stdout as string }),
  );
  const output = await readFile(path.join(runner, 'output'), 'utf8');
  const value = (name: string) =>
    new RegExp(`^${name}<<(\\S+)\\n([\\s\\S]*?)\\n\\1$`, 'm').exec(output)?.[2];
  return { ...result, value, summary: await readFile(path.join(runner, 'summary'), 'utf8') };
}

describe('bundled action', () => {
  it('writes outputs, reports and a summary', async () => {
    const run = await runAction(healthy);
    expect(run.code).toBe(0);
    expect(run.value('score')).toBe('99');
    expect(run.value('grade')).toBe('A');
    expect(run.value('findings-count')).toBe('0');
    expect(JSON.parse(await readFile(run.value('json-path')!, 'utf8')).score).toBe(99);
    expect(await readFile(run.value('report-path')!, 'utf8')).toContain('owner/demo');
    expect(run.summary).toContain('Category breakdown');
  });

  it('fails below the threshold but still sets outputs', async () => {
    const run = await runAction({}, { 'fail-on-score-below': '50' });
    expect(run.code).toBe(1);
    expect(run.value('score')).toBe('0');
    expect(run.stdout).toContain('below the required 50');
  });

  it('rejects invalid input', async () => {
    const run = await runAction({}, { 'report-format': 'pdf' });
    expect(run.code).toBe(1);
    expect(run.stdout).toContain('report-format');
  });

  it('declares every input and output it uses', async () => {
    expect(action.runs).toEqual({ using: 'node24', main: 'dist/index.js' });
    const main = await readFile('src/main.ts', 'utf8');
    for (const [, name] of main.matchAll(/setOutput\(\s*'([\w-]+)'/g)) {
      expect(Object.keys(action.outputs)).toContain(name);
    }
    const inputs = await readFile('src/inputs.ts', 'utf8');
    for (const [, name] of inputs.matchAll(/^ {2}'([\w-]+)':/gm)) {
      expect(Object.keys(action.inputs)).toContain(name);
    }
  });
});
