import { recommendations, type Report } from '../scoring.js';

export function renderJson(report: Report): string {
  const checks = report.categories.flatMap((category) =>
    category.checks.map((c) => ({ category: category.id, ...c })),
  );
  const select = (...statuses: string[]) => checks.filter((c) => statuses.includes(c.status));

  return `${JSON.stringify(
    {
      schemaVersion: 1,
      repository: report.repository,
      generatedAt: report.generatedAt,
      score: report.score,
      grade: report.grade,
      categories: Object.fromEntries(report.categories.map((c) => [c.id, c.score])),
      weights: Object.fromEntries(report.categories.map((c) => [c.id, c.weight])),
      findings: select('fail', 'partial'),
      positives: select('pass'),
      unscored: select('unknown', 'info'),
      recommendations: recommendations(report.categories),
      notes: report.notes,
    },
    null,
    2,
  )}\n`;
}
