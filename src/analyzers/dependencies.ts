import { MANIFEST } from './structure.js';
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

/** Lockfiles by manifest name. Ecosystems without a lockfile convention are not listed. */
const LOCKFILES: Record<string, string[]> = {
  'package.json': [
    'package-lock.json',
    'npm-shrinkwrap.json',
    'yarn.lock',
    'pnpm-lock.yaml',
    'bun.lock',
    'bun.lockb',
  ],
  'pyproject.toml': ['poetry.lock', 'uv.lock', 'pdm.lock', 'Pipfile.lock'],
  Pipfile: ['Pipfile.lock'],
  'Cargo.toml': ['Cargo.lock'],
  'go.mod': ['go.sum'],
  Gemfile: ['Gemfile.lock'],
  'composer.json': ['composer.lock'],
  'mix.exs': ['mix.lock'],
  'pubspec.yaml': ['pubspec.lock'],
};

const directoryOf = (file: string) => file.slice(0, file.length - basename(file).length);

export async function analyzeDependencies({ repo }: Context): Promise<Check[]> {
  const manifests = findFiles(repo.files, MANIFEST).filter(
    (file) => !/(^|\/)(tests?|fixtures|examples?|__fixtures__)\//i.test(file),
  );
  if (manifests.length === 0) {
    return [check('deps.manifest', 'Package manifest', 4, 'unknown', 'No package manifest found.')];
  }

  const invalid: string[] = [];
  const unlocked: string[] = [];
  let lockable = 0;
  let json = 0;
  for (const file of manifests.slice(0, 100)) {
    const name = basename(file);
    let needsLock = name in LOCKFILES;
    if (name === 'package.json' || name === 'composer.json') {
      json += 1;
      const manifest = parseJson((await repo.read(file)) ?? '');
      if (!manifest) {
        invalid.push(file);
        continue;
      }
      needsLock = [
        'dependencies',
        'devDependencies',
        'optionalDependencies',
        'require',
        'require-dev',
      ].some((key) => isRecord(manifest[key]) && Object.keys(manifest[key]).length > 0);
    } else if (name === 'go.mod') {
      needsLock = /^[ \t]*require\b/m.test((await repo.read(file)) ?? '');
    } else if (/^requirements[\w.-]*\.txt$/.test(name)) {
      // A fully pinned requirements file is its own lock.
      const entries = ((await repo.read(file)) ?? '')
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line && !/^[#-]/.test(line));
      if (entries.length === 0) continue;
      lockable += 1;
      if (!entries.every((line) => /==|@/.test(line.split(';')[0] ?? ''))) unlocked.push(file);
      continue;
    }
    if (!needsLock) continue;
    lockable += 1;
    // The lockfile may sit next to the manifest or higher up (workspaces).
    const locked = repo.files.some(
      (candidate) =>
        LOCKFILES[name]?.includes(basename(candidate)) &&
        directoryOf(file).startsWith(directoryOf(candidate)),
    );
    if (!locked) unlocked.push(file);
  }

  const updates = findFiles(
    repo.files,
    /^(\.github\/dependabot\.ya?ml|(\.github\/)?renovate\.json5?|\.renovaterc(\.json)?)$/,
  );
  const checks = [
    check(
      'deps.manifest',
      'Package manifest',
      2,
      'pass',
      `${manifests.length} manifest(s), e.g. ${manifests[0]}.`,
    ),
  ];
  if (lockable > 0) {
    checks.push(
      check(
        'deps.lockfile',
        'Locked dependency versions',
        4,
        passIf(unlocked.length === 0),
        unlocked.length
          ? `No lockfile or exact pins for: ${unlocked.slice(0, 5).join(', ')}.`
          : 'Dependency versions are locked.',
        'Commit a lockfile (libraries may choose not to).',
      ),
    );
  }
  if (json > 0) {
    checks.push(
      check(
        'deps.parse',
        'Manifests are valid',
        2,
        passIf(invalid.length === 0),
        invalid.length
          ? `Invalid JSON: ${invalid.slice(0, 5).join(', ')}.`
          : 'JSON manifests parse.',
        'Fix the malformed manifest.',
      ),
    );
  }
  checks.push(
    check(
      'deps.updates',
      'Automated dependency updates',
      2,
      passIf(updates.length > 0),
      updates.length ? `Found ${updates[0]}.` : 'No Dependabot or Renovate configuration.',
      'Enable Dependabot or Renovate.',
    ),
  );
  return checks;
}
