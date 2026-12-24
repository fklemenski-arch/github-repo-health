import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const result = await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  metafile: true,
  legalComments: 'none',
  // Some dependencies are CommonJS and expect these globals.
  banner: {
    js: [
      "import { createRequire as __createRequire } from 'node:module';",
      "import { fileURLToPath as __toPath } from 'node:url';",
      "import { dirname as __toDir } from 'node:path';",
      'const require = __createRequire(import.meta.url);',
      'const __filename = __toPath(import.meta.url);',
      'const __dirname = __toDir(__filename);',
    ].join('\n'),
  },
});

// Ship the licenses of everything that ended up in the bundle.
const packages = new Set();
for (const input of Object.keys(result.metafile.inputs)) {
  const match = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(input);
  if (match) packages.add(match[1]);
}
const notices = [...packages].sort().map((directory) => {
  const manifest = JSON.parse(readFileSync(path.join(directory, 'package.json'), 'utf8'));
  const file = existsSync(directory) && readdirSync(directory).find((f) => /^licen[cs]e/i.test(f));
  const raw = file ? readFileSync(path.join(directory, file), 'utf8') : '';
  const text = raw.replace(/\r\n/g, '\n').trim();
  return `${manifest.name}@${manifest.version} (${manifest.license ?? 'see package'})\n${text}`;
});
writeFileSync('dist/licenses.txt', `${notices.join('\n\n---\n\n')}\n`);
