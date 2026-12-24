import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const created: string[] = [];

/** Creates a throwaway repository from a map of relative path to file contents. */
export async function fixture(files: Record<string, string> = {}): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'repo-health-'));
  created.push(root);
  for (const [relative, contents] of Object.entries(files)) {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contents);
  }
  return root;
}

export async function cleanup(): Promise<void> {
  await Promise.all(created.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
}

export const healthy: Record<string, string> = {
  'README.md': `# Demo\n\n${'A useful library that does useful things. '.repeat(40)}\n\n## Installation\n\n\`\`\`sh\nnpm i demo\n\`\`\`\n\n## Usage\n\n\`\`\`js\nimport demo from 'demo';\n\`\`\`\n\n## License\n\nMIT\n`,
  'CONTRIBUTING.md': '# Contributing\n',
  LICENSE: 'MIT License\n',
  '.gitignore': 'node_modules/\n',
  '.editorconfig': 'root = true\n',
  'package.json': JSON.stringify({
    scripts: { test: 'vitest run' },
    devDependencies: { vitest: '^1.0.0' },
  }),
  'package-lock.json': '{}',
  'vitest.config.ts': 'export default {};\n',
  'src/index.ts': 'export const a = 1;\n',
  'tests/index.test.ts': 'test("a", () => {});\n',
  '.github/dependabot.yml': 'version: 2\nupdates: []\n',
  '.github/workflows/ci.yml':
    'on: [push]\npermissions:\n  contents: read\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v7\n      - run: npm ci\n      - run: npm test\n',
};
