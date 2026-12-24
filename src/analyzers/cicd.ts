import { parse } from 'yaml';
import { basename, check, findFiles, isRecord, type Check, type Context } from './types.js';

const OTHER_CI =
  /^(\.gitlab-ci\.yml|\.circleci\/config\.yml|Jenkinsfile|azure-pipelines\.yml|\.travis\.yml|bitbucket-pipelines\.yml)$/;
// Every pattern is anchored or bounded, so hostile workflow text cannot cause backtracking.
const PREFIX =
  /^(?:\w+=\S*\s+|(?:sudo|time|npx|bunx|(?:poetry|pipenv|uv|pdm|hatch) run|bundle exec|(?:pnpm|yarn) exec|python3? -m)\s+)*/;
const TEST_COMMAND =
  /^(?:(?:npm|pnpm|yarn|bun) (?:run )?(?:test|t)(?![\w-])|(?:vitest|jest|mocha|pytest|tox|nox|rspec|phpunit|ctest)(?![\w-])|(?:go|cargo|dotnet|deno|mix|swift|bazel|rails|make) test(?![\w-]))/;
const BUILD_TOOL = /^(?:\.\/)?(?:mvn|mvnw|gradle|gradlew)\s/;
const EXPRESSION = /\$\{\{([^}]{0,500})\}\}/g;
const UNTRUSTED =
  /github\.head_ref|github\.event\.[\w.]{0,100}(title|body|message|head\.ref|label)/;

/** True when a command in the script, not merely a mention, runs tests. */
export function runsTestCommand(script: string): boolean {
  return script.split(/\n|&&|\|\||;/).some((part) => {
    const command = part
      .trim()
      .slice(0, 500)
      .replace(/[ \t]+/g, ' ')
      .replace(PREFIX, '');
    if (command.startsWith('#')) return false;
    if (BUILD_TOOL.test(command)) return /\s(test|verify|check|build)\b/.test(command);
    return TEST_COMMAND.test(command);
  });
}

const interpolatesUntrustedData = (script: string): boolean =>
  [...script.matchAll(EXPRESSION)].some((match) => UNTRUSTED.test(match[1] ?? ''));

export async function analyzeCicd({ repo }: Context): Promise<Check[]> {
  const workflows = findFiles(repo.files, /^\.github\/workflows\/[^/]+\.ya?ml$/);
  const otherCi = findFiles(repo.files, OTHER_CI);
  const problems: string[] = [];
  let runsTests = false;
  let reusable = false;
  let parsed = 0;
  let explicit = 0;

  for (const file of workflows.slice(0, 100)) {
    const name = basename(file);
    let workflow: unknown;
    try {
      workflow = parse((await repo.read(file)) ?? '', { maxAliasCount: 50, logLevel: 'error' });
    } catch {
      problems.push(`${name}: invalid YAML`);
      continue;
    }
    if (!isRecord(workflow) || !isRecord(workflow.jobs) || !workflow.on) {
      problems.push(`${name}: missing "on" or "jobs"`);
      continue;
    }
    parsed += 1;
    const jobs = Object.values(workflow.jobs).filter(isRecord);
    if (
      workflow.permissions !== undefined ||
      (jobs.length > 0 && jobs.every((job) => job.permissions !== undefined))
    ) {
      explicit += 1;
    }
    if ([workflow, ...jobs].some((scope) => scope.permissions === 'write-all')) {
      problems.push(`${name}: grants write-all permissions`);
    }

    const triggers = workflow.on;
    const usesTarget =
      triggers === 'pull_request_target' ||
      (Array.isArray(triggers) && triggers.includes('pull_request_target')) ||
      (isRecord(triggers) && 'pull_request_target' in triggers);

    for (const job of jobs) {
      if (typeof job.uses === 'string') reusable = true;
      const steps = Array.isArray(job.steps) ? job.steps.filter(isRecord) : [];
      for (const step of steps) {
        if (typeof step.run === 'string') {
          if (runsTestCommand(step.run)) runsTests = true;
          if (interpolatesUntrustedData(step.run)) {
            problems.push(`${name}: untrusted event data is interpolated into a run script`);
          }
        }
        if (typeof step.uses !== 'string') continue;
        if (/@(main|master)$/.test(step.uses)) {
          problems.push(`${name}: action pinned to a moving branch (${step.uses})`);
        }
        const value = isRecord(step.with) ? step.with.ref : undefined;
        const ref = typeof value === 'string' ? value : '';
        if (
          usesTarget &&
          step.uses.startsWith('actions/checkout@') &&
          /head|refs\/pull\//.test(ref)
        ) {
          problems.push(`${name}: pull_request_target checks out untrusted pull request code`);
        }
      }
    }
  }

  const unique = [...new Set(problems)];
  const none = workflows.length === 0;
  // Another CI system cannot be inspected, so only its presence is scored (half credit).
  if (none && otherCi.length > 0) {
    return [
      check(
        'cicd.workflows',
        'Continuous integration',
        5,
        'partial',
        `Another CI system detected (${otherCi.join(', ')}); it is not inspected.`,
        'Only GitHub Actions workflows can be inspected.',
      ),
    ];
  }
  return [
    check(
      'cicd.workflows',
      'Continuous integration',
      5,
      parsed > 0 ? 'pass' : 'fail',
      none
        ? 'No CI configuration found.'
        : `${parsed} of ${workflows.length} GitHub Actions workflow(s) could be parsed.`,
      'Add a workflow under .github/workflows/.',
    ),
    check(
      'cicd.tests',
      'Automated tests in CI',
      4,
      runsTests ? 'pass' : reusable ? 'unknown' : 'fail',
      runsTests
        ? 'A workflow step runs a test command.'
        : 'No recognised test command found in workflow steps.',
      'Run your test command in a CI workflow.',
    ),
    check(
      'cicd.permissions',
      'Explicit workflow permissions',
      3,
      parsed === 0 ? 'unknown' : explicit === parsed ? 'pass' : explicit ? 'partial' : 'fail',
      `${explicit} of ${parsed} parsed workflow(s) declare permissions.`,
      'Add a least-privilege "permissions" block to every workflow.',
    ),
    check(
      'cicd.problems',
      'Workflow configuration',
      3,
      none ? 'unknown' : unique.length ? 'fail' : 'pass',
      unique.length ? unique.slice(0, 10).join('; ') : 'No common configuration problems found.',
      'Fix the listed workflow problems.',
    ),
  ];
}
