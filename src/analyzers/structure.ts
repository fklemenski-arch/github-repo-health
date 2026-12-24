import { basename, check, findFiles, passIf, type Check, type Context } from './types.js';

export const SOURCE =
  /\.([cm]?[jt]sx?|py|rb|go|rs|java|kt|php|cs|swift|c|h|cpp|hpp|scala|ex|exs|dart|sh)$/i;
export const MANIFEST =
  /(^|\/)(package\.json|pyproject\.toml|setup\.py|requirements[\w.-]*\.txt|Pipfile|go\.mod|Cargo\.toml|pom\.xml|build\.gradle(\.kts)?|Gemfile|composer\.json|[^/]+\.(csproj|fsproj)|mix\.exs|pubspec\.yaml|Package\.swift)$/;

export async function analyzeStructure({ repo }: Context): Promise<Check[]> {
  const { files } = repo;
  const code = findFiles(files, SOURCE);
  const rootCode = code.filter((file) => !file.includes('/') && !/(\.config\.|^\.)/.test(file));
  const manifests = [...findFiles(files, MANIFEST), ...findFiles(files, /^(Makefile|Dockerfile)$/)];
  const tooling = findFiles(
    files,
    /^(\.editorconfig|\.prettierrc[\w.]*|prettier\.config\.\w+|eslint\.config\.\w+|\.eslintrc[\w.]*|biome\.jsonc?|ruff\.toml|\.ruff\.toml|\.flake8|\.golangci\.ya?ml|rustfmt\.toml|clippy\.toml|\.rubocop\.yml|\.clang-format|tsconfig\.json|\.pre-commit-config\.yaml)$/,
  );
  const junk = files.filter((file) =>
    /^(\.env(\.local|\.production)?|\.DS_Store|Thumbs\.db|id_rsa|id_ed25519)$/.test(basename(file)),
  );
  const gitignore = files.includes('.gitignore');

  return [
    check(
      'structure.source',
      'Source organisation',
      4,
      files.length === 0
        ? 'fail'
        : code.length === 0
          ? 'unknown'
          : rootCode.length <= 5
            ? 'pass'
            : rootCode.length <= 15
              ? 'partial'
              : 'fail',
      `${code.length} source files, ${rootCode.length} of them in the repository root.`,
      'Move source files into a folder such as src/.',
    ),
    check(
      'structure.gitignore',
      '.gitignore',
      3,
      passIf(gitignore),
      gitignore ? '.gitignore found.' : 'No root .gitignore.',
      'Add a .gitignore for build output, dependencies and local secrets.',
    ),
    check(
      'structure.manifest',
      'Project manifest or build file',
      3,
      passIf(manifests.length > 0),
      manifests.length ? `Found ${manifests[0]}.` : 'No manifest or build file found.',
      'Add the standard manifest for your language.',
    ),
    check(
      'structure.tooling',
      'Editor, lint or format configuration',
      2,
      passIf(tooling.length > 0),
      tooling.length ? `Found ${tooling.join(', ')}.` : 'No editor or lint configuration found.',
      'Add .editorconfig or a linter/formatter configuration.',
    ),
    check(
      'structure.junk',
      'No local or secret files',
      3,
      junk.length ? 'fail' : files.length === 0 || repo.truncated ? 'unknown' : 'pass',
      junk.length
        ? `Present in the checkout: ${junk.slice(0, 10).join(', ')}.`
        : 'No .env, private key or OS metadata files found.',
      'Remove these files from version control and rotate any exposed secrets.',
    ),
  ];
}
