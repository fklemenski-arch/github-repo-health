import { recommendations, type Report, type ScoredCategory } from '../scoring.js';
import { escapeMarkdown as escape } from './sanitize.js';

const interpretation = (score: number): string =>
  score >= 90
    ? 'Excellent: the usual health signals are in place.'
    : score >= 70
      ? 'Good, with some clear gaps to close.'
      : score >= 50
        ? 'Fair: several important practices are missing.'
        : 'Needs attention: many basics are missing.';

const bar = (category: ScoredCategory): string => {
  if (category.score === null) return 'Not assessed';
  const filled = Math.round((category.score / category.weight) * 10);
  return '█'.repeat(filled) + '░'.repeat(10 - filled);
};

export function renderMarkdown(report: Report): string {
  const checks = report.categories.flatMap((category) =>
    category.checks.map((c) => ({ ...c, category: category.title })),
  );
  const list = (statuses: string[], icon: string) => {
    const lines = checks
      .filter((c) => statuses.includes(c.status))
      .map((c) => `- ${icon} **${c.category} · ${c.title}:** ${escape(c.detail)}`);
    return lines.length ? lines : ['- None.'];
  };
  const advice = recommendations(report.categories).map(
    (r, index) => `${index + 1}. ${escape(r.text)} _(about +${r.impact} points)_`,
  );

  return [
    `# Repository Health: ${escape(report.repository)}`,
    '',
    `**Score: ${report.score}/100 · Grade ${report.grade}**`,
    '',
    interpretation(report.score),
    '',
    `Analyzed at ${report.generatedAt}`,
    '',
    '## Category breakdown',
    '',
    '| Category | Points | |',
    '| --- | ---: | --- |',
    ...report.categories.map(
      (c) => `| ${c.title} | ${c.score === null ? '–' : `${c.score} / ${c.weight}`} | ${bar(c)} |`,
    ),
    '',
    '## Problems',
    '',
    ...list(['fail', 'partial'], '⚠️'),
    '',
    '## Recommendations',
    '',
    ...(advice.length ? advice : ['Nothing to recommend.']),
    '',
    '## Positive findings',
    '',
    ...list(['pass'], '✅'),
    '',
    '<details><summary>Technical details</summary>',
    '',
    '### Not scored or not checked',
    '',
    ...list(['unknown', 'info'], 'ℹ️'),
    ...report.notes.map((note) => `- ${escape(note)}`),
    '',
    '### All checks',
    '',
    '| Check | Result | Max points |',
    '| --- | --- | ---: |',
    ...checks.map((c) => `| \`${c.id}\` | ${c.status} | ${c.points} |`),
    '',
    '</details>',
    '',
  ].join('\n');
}
