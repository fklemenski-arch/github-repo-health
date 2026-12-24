import { describe, expect, it } from 'vitest';
import { renderJson } from '../src/report/json.js';
import { renderMarkdown } from '../src/report/markdown.js';
import { escapeMarkdown } from '../src/report/sanitize.js';
import { renderBadge } from '../src/report/svg.js';
import type { Report } from '../src/scoring.js';

const report: Report = {
  repository: 'o/r',
  generatedAt: '2026-06-01T00:00:00.000Z',
  score: 62,
  grade: 'D',
  categories: [
    {
      id: 'testing',
      title: 'Testing',
      weight: 20,
      score: 12,
      checks: [
        { id: 'a', title: 'Has tests', points: 6, status: 'pass', detail: 'yes' },
        {
          id: 'b',
          title: 'Small',
          points: 1,
          status: 'fail',
          detail: 'x',
          recommendation: 'minor fix',
        },
        {
          id: 'c',
          title: 'Big',
          points: 3,
          status: 'fail',
          detail: '<img src=x>\n| @admin',
          recommendation: 'major fix',
        },
      ],
    },
    { id: 'maintenance', title: 'Maintenance', weight: 20, score: null, checks: [] },
  ],
  notes: [],
};

describe('reports', () => {
  it('renders every section with recommendations by impact', () => {
    const markdown = renderMarkdown(report);
    for (const heading of [
      'o/r',
      '62/100',
      'Category breakdown',
      'Problems',
      'Positive findings',
      'Recommendations',
      'Technical details',
      'Not assessed',
    ]) {
      expect(markdown).toContain(heading);
    }
    expect(markdown.indexOf('major fix')).toBeLessThan(markdown.indexOf('minor fix'));
  });

  it('neutralises untrusted text', () => {
    const markdown = renderMarkdown(report);
    expect(markdown).not.toContain('<img');
    expect(markdown).not.toContain(' @admin');
    expect(escapeMarkdown('a\n::error::b')).not.toContain('\n');
  });

  it('produces the documented JSON shape', () => {
    const json = JSON.parse(renderJson(report));
    expect(json.score).toBe(62);
    expect(json.categories).toEqual({ testing: 12, maintenance: null });
    expect(json.findings).toHaveLength(2);
    expect(json.positives).toHaveLength(1);
    expect(json.recommendations[0].text).toBe('major fix');
  });

  it('draws a badge', () => {
    const svg = renderBadge(62, 'D');
    expect(svg).toContain('<svg');
    expect(svg).toContain('62/100');
  });
});
