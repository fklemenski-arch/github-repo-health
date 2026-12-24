import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DefaultArtifactClient } from '@actions/artifact';
import * as core from '@actions/core';
import * as github from '@actions/github';
import { defaults } from '@actions/github/lib/utils';
import { analyze } from './analyzers/index.js';
import { scanRepository } from './fs/repository.js';
import { publishComment } from './github/comment.js';
import { describeError, fetchMetadata, type Client } from './github/metadata.js';
import { parseInputs } from './inputs.js';
import { renderJson } from './report/json.js';
import { renderMarkdown } from './report/markdown.js';
import { renderBadge } from './report/svg.js';
import { bestCaseScore, gradeFor, scoreCategories, type Report } from './scoring.js';

const REQUEST_TIMEOUT_MS = 15_000;

function createClient(token: string): Client | undefined {
  if (!token) return undefined;
  // Keep the toolkit's proxy-aware defaults and give every request its own timeout.
  const client = github.getOctokit(token, { request: { ...defaults.request } });
  client.hook.before('request', (options) => {
    options.request = { ...options.request, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) };
  });
  return client;
}

export async function run(): Promise<void> {
  const inputs = parseInputs((name) => core.getInput(name));
  const token = core.getInput('github-token');
  if (token) core.setSecret(token);

  const [owner = '', name = ''] = (process.env.GITHUB_REPOSITORY ?? '').split('/');
  const repo = await scanRepository(process.env.GITHUB_WORKSPACE || process.cwd());
  const notes: string[] = [];
  if (repo.files.length === 0) {
    core.warning('The workspace is empty. Did you run actions/checkout first?');
    notes.push('The workspace contained no files.');
  }
  if (repo.truncated) {
    notes.push('Scan limits were reached, so some files were not analyzed.');
  }

  const metadata = inputs.enabled.maintenance
    ? await fetchMetadata(createClient(token), owner, name)
    : { available: false as const, reason: 'maintenance analysis is disabled' };

  const now = new Date();
  const results = await analyze({ repo, metadata, now }, inputs.enabled);
  const scored = scoreCategories(results);
  const report: Report = {
    repository: owner && name ? `${owner}/${name}` : 'local repository',
    generatedAt: now.toISOString(),
    grade: gradeFor(scored.score),
    ...scored,
    notes,
  };
  const markdown = renderMarkdown(report);

  // Written outside the checkout, so repository content cannot redirect these writes.
  const directory = await mkdtemp(path.join(process.env.RUNNER_TEMP || tmpdir(), 'repo-health-'));
  const written: string[] = [];
  const save = async (file: string, contents: string) => {
    const target = path.join(directory, file);
    await writeFile(target, contents, { flag: 'wx' });
    written.push(target);
    return target;
  };
  const reportPath = inputs.reportFormat === 'json' ? '' : await save('repo-health.md', markdown);
  const jsonPath =
    inputs.reportFormat === 'markdown' ? '' : await save('repo-health.json', renderJson(report));
  await save('repo-health-badge.svg', renderBadge(report.score, report.grade));

  core.setOutput('score', report.score);
  core.setOutput('grade', report.grade);
  core.setOutput('report-path', reportPath);
  core.setOutput('json-path', jsonPath);
  core.setOutput(
    'findings-count',
    report.categories
      .flatMap((c) => c.checks)
      .filter((c) => c.status === 'fail' || c.status === 'partial').length,
  );
  core.info(`Repository health: ${report.score}/100 (grade ${report.grade})`);

  if (process.env.GITHUB_STEP_SUMMARY) {
    try {
      await core.summary.addRaw(markdown).write();
    } catch {
      core.warning('Could not write the job summary.');
    }
  }
  if (inputs.uploadReport) await upload(written, directory);
  if (inputs.commentOnPr) await comment(token, markdown);

  if (report.score < inputs.failBelow) {
    const message = `Score ${report.score} is below the required ${inputs.failBelow}.`;
    // An API outage alone must not fail the build.
    if (inputs.enabled.maintenance && bestCaseScore(results) >= inputs.failBelow) {
      core.warning(`${message} Not failing, because repository metadata could not be read.`);
    } else {
      core.setFailed(message);
    }
  }
}

async function upload(files: string[], directory: string): Promise<void> {
  if (!process.env.ACTIONS_RUNTIME_TOKEN) {
    core.info('Artifact upload skipped: not running on a GitHub Actions runner.');
    return;
  }
  const artifact = `repo-health-report-${process.env.GITHUB_JOB || 'job'}`;
  try {
    await new DefaultArtifactClient().uploadArtifact(artifact, files, directory);
  } catch {
    core.warning(
      `Could not upload artifact "${artifact}". Matrix jobs share a name, and GitHub Enterprise Server is not supported.`,
    );
  }
}

async function comment(token: string, markdown: string): Promise<void> {
  const client = createClient(token);
  if (!client) {
    core.warning('Pull request comment skipped: no token.');
    return;
  }
  try {
    const { eventName, repo, payload } = github.context;
    const result = await publishComment(client, { eventName, repo, payload }, markdown);
    core.info(`Pull request comment ${result}.`);
  } catch (error) {
    core.warning(
      `Pull request comment failed (${describeError(error)}). It needs "pull-requests: write".`,
    );
  }
}
