import { check, findFiles, passIf, type Check, type Context } from './types.js';

export async function analyzeDocumentation({ repo }: Context): Promise<Check[]> {
  const readmePath = [/^readme(\.\w+)?$/i, /^(\.github|docs)\/readme(\.\w+)?$/i]
    .flatMap((pattern) => findFiles(repo.files, pattern))
    .at(0);
  const readme = (readmePath && (await repo.read(readmePath))) || '';
  const length = readme.trim().length;
  // Markdown "#" headings and reStructuredText underlines, ignoring fenced code.
  const headingLines: string[] = [];
  let fenced = false;
  let previous = '';
  for (const line of readme.split('\n').map((l) => l.trim())) {
    if (/^(```|~~~)/.test(line)) fenced = !fenced;
    else if (!fenced) {
      if (/^#{1,6}[ \t]/.test(line)) headingLines.push(line);
      else if (previous && /^[=\-~^]{3,}$/.test(line)) headingLines.push(previous);
    }
    previous = fenced ? '' : line;
  }
  const headings = headingLines.length;
  const heading = (words: string) => {
    const pattern = new RegExp(`\\b(${words})\\b`, 'i');
    return headingLines.some((line) => pattern.test(line));
  };

  const install =
    heading('install|installation|installing|setup|getting started') ||
    /\b(npm (i|install)|pip install|yarn add|pnpm add|cargo (add|install)|go (get|install)|gem install)\b/.test(
      readme,
    );
  const usage = heading('usage|example|examples|quick ?start|how to use');
  const contributing =
    findFiles(repo.files, /^(\.github\/|docs\/)?contributing(\.\w+)?$/i).length > 0 ||
    heading('contributing|contribute');
  const license = findFiles(
    repo.files,
    /^(licen[cs]e|copying)(-[a-z0-9]+(-?\d\.\d)?)?(\.(md|txt|rst))?$/i,
  );
  const organised = headings >= 3 || findFiles(repo.files, /^docs\/.+\.(md|mdx|rst|adoc)$/i).length;

  return [
    check(
      'docs.readme',
      'README',
      6,
      passIf(length > 0),
      length > 0 ? `Found ${readmePath}.` : 'No README with content was found.',
      'Add a README.md that explains what the project does.',
    ),
    check(
      'docs.length',
      'README detail',
      3,
      length >= 1500 ? 'pass' : length >= 500 ? 'partial' : 'fail',
      `README has ${length} characters (1500 for full points, 500 for half).`,
      'Expand the README with purpose, features and examples.',
    ),
    check(
      'docs.install',
      'Installation instructions',
      3,
      passIf(install),
      install ? 'Installation instructions detected.' : 'No installation instructions detected.',
      'Add an "Installation" section to the README.',
    ),
    check(
      'docs.usage',
      'Usage examples',
      3,
      passIf(usage),
      usage ? 'Usage section detected.' : 'No usage or example section detected.',
      'Add a "Usage" section with a short example.',
    ),
    check(
      'docs.contributing',
      'Contribution guidelines',
      2,
      passIf(contributing),
      contributing ? 'Contribution guidance found.' : 'No contribution guidance found.',
      'Add CONTRIBUTING.md.',
    ),
    check(
      'docs.license',
      'License',
      2,
      passIf(license.length > 0),
      license.length ? `Found ${license[0]}.` : 'No license file found.',
      'Add a LICENSE file so others know how they may use the code.',
    ),
    check(
      'docs.organisation',
      'Documentation organisation',
      1,
      passIf(Boolean(organised)),
      organised
        ? 'Documentation is organised into sections.'
        : 'Documentation has little structure.',
      'Use headings in the README or add a docs/ folder.',
    ),
  ];
}
