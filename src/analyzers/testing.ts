import { SOURCE } from './structure.js';
import {
  basename,
  check,
  findFiles,
  isRecord,
  parseJson,
  passIf,
  type Check,
  type Context,
} from './types.js';

const TEST_PATTERNS = [
  /\.(test|spec)\.[cm]?[jt]sx?$/,
  /_(test|spec)\.(go|py|rb|exs|dart)$/,
  /(^|\/)test_[^/]+\.py$/,
  /(Test|Tests|Spec)\.(java|kt|cs|php|swift|scala)$/,
];
const TEST_DIRECTORY = /(^|\/)(tests?|__tests__|spec)\//i;
const NOT_A_TEST = /^(__init__\.py|conftest\.py|helpers?\.\w+|setup\.\w+)$/;
const DEPENDENCY_FILES =
  /(^|\/)(package\.json|pyproject\.toml|requirements[\w.-]*\.txt|setup\.cfg|setup\.py|tox\.ini|pom\.xml|build\.gradle(\.kts)?|Gemfile|composer\.json|[^/]+\.csproj)$/;
const CONFIG =
  /(^|\/)((jest|vitest|playwright|cypress|karma)\.config\.[cm]?[jt]s|\.mocharc[\w.]*|pytest\.ini|tox\.ini|conftest\.py|phpunit\.xml(\.dist)?|\.rspec)$/;

/** Rejects placeholders that only print or exit. */
const isRealTestScript = (script: string): boolean =>
  !script.includes('no test specified') &&
  script.split(/&&|\|\||;/).some((part) => !/^\s*(echo|exit|true|$)/.test(part));

export async function analyzeTesting({ repo }: Context): Promise<Check[]> {
  const testFiles = repo.files.filter(
    (file) =>
      !NOT_A_TEST.test(basename(file)) &&
      (TEST_PATTERNS.some((pattern) => pattern.test(file)) ||
        (TEST_DIRECTORY.test(file) && SOURCE.test(file))),
  );

  // Rust unit tests usually live next to the code.
  let rustInline = false;
  for (const file of findFiles(repo.files, /\.rs$/).slice(0, 500)) {
    if (/#\[(cfg\(test\)|(\w{1,30}::)?test\b)/.test((await repo.read(file)) ?? '')) {
      rustInline = true;
      break;
    }
  }

  const frameworks = new Set<string>();
  let testScript = false;
  let pytestSection = false;
  for (const file of findFiles(repo.files, DEPENDENCY_FILES).slice(0, 50)) {
    const text = (await repo.read(file)) ?? '';
    if (basename(file) === 'package.json') {
      const manifest = parseJson(text);
      const deps = {
        ...(isRecord(manifest?.dependencies) ? manifest.dependencies : {}),
        ...(isRecord(manifest?.devDependencies) ? manifest.devDependencies : {}),
      };
      for (const [name, label] of [
        ['jest', 'Jest'],
        ['vitest', 'Vitest'],
        ['mocha', 'Mocha'],
        ['ava', 'AVA'],
        ['jasmine', 'Jasmine'],
        ['@playwright/test', 'Playwright'],
        ['cypress', 'Cypress'],
      ] as const) {
        if (Object.hasOwn(deps, name)) frameworks.add(label);
      }
      const script = isRecord(manifest?.scripts) ? manifest.scripts.test : undefined;
      if (typeof script === 'string' && isRealTestScript(script)) {
        testScript = true;
        if (/\bnode\b/.test(script) && /--test\b/.test(script)) frameworks.add('Node test runner');
      }
      continue;
    }
    if (/\[tool[.:]pytest/.test(text)) pytestSection = true;
    if (/\bpytest\b/.test(text)) frameworks.add('pytest');
    if (/junit/i.test(text)) frameworks.add('JUnit');
    if (/\brspec\b/.test(text)) frameworks.add('RSpec');
    if (/phpunit/i.test(text)) frameworks.add('PHPUnit');
    if (/\b(xunit|nunit|MSTest)\b/i.test(text)) frameworks.add('.NET test framework');
  }

  const configs = findFiles(repo.files, CONFIG);
  if (configs.some((file) => /(pytest\.ini|conftest\.py)$/.test(file))) frameworks.add('pytest');
  const has = (pattern: RegExp) => findFiles(repo.files, pattern).length > 0;
  const goTests = has(/_test\.go$/) && has(/(^|\/)go\.mod$/);
  const cargoTests = (rustInline || has(/^tests\/.+\.rs$/)) && has(/(^|\/)Cargo\.toml$/);
  if (goTests) frameworks.add('Go test');
  if (cargoTests) frameworks.add('Cargo test');

  const present = testFiles.length > 0 || rustInline;
  const configured = testScript || pytestSection || configs.length > 0 || goTests || cargoTests;

  const checks = [
    check(
      'testing.files',
      'Tests exist',
      11,
      passIf(present),
      present
        ? `${testFiles.length} test files detected${rustInline ? ' plus inline Rust tests' : ''}.`
        : 'No test files detected.',
      'Add automated tests, for example in a tests/ folder.',
    ),
    check(
      'testing.framework',
      'Test framework',
      5,
      passIf(frameworks.size > 0),
      frameworks.size ? `Detected: ${[...frameworks].join(', ')}.` : 'No known framework detected.',
      'Adopt a standard test framework and declare it as a dependency.',
    ),
    check(
      'testing.config',
      'Test command or configuration',
      4,
      passIf(configured),
      configured ? 'A test command or configuration exists.' : 'No test configuration found.',
      'Add a test script or framework configuration.',
    ),
  ];

  const coverage = await readCoverage({ repo });
  if (coverage) checks.push(check('testing.coverage', 'Coverage report', 0, 'info', coverage));
  return checks;
}

async function readCoverage({ repo }: Pick<Context, 'repo'>): Promise<string | undefined> {
  const summary = parseJson((await repo.read('coverage/coverage-summary.json')) ?? '');
  const total = isRecord(summary?.total) ? summary.total : undefined;
  const lines = isRecord(total?.lines) ? total.lines.pct : undefined;
  if (typeof lines === 'number') {
    return `Line coverage ${lines}% according to coverage/coverage-summary.json. Not scored.`;
  }
  if (repo.files.includes('coverage/lcov.info')) {
    return 'coverage/lcov.info is present. Its contents are not scored.';
  }
  return undefined;
}
