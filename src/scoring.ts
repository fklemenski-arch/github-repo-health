import type { CategoryResult, Check } from './analyzers/types.js';

export interface ScoredCategory extends CategoryResult {
  /** Points out of `weight`, or null when too little could be checked. */
  score: number | null;
}

export interface Report {
  repository: string;
  generatedAt: string;
  score: number;
  grade: string;
  categories: ScoredCategory[];
  notes: string[];
}

const CREDIT = { pass: 1, partial: 0.5, fail: 0, unknown: 0, info: 0 } as const;

export const assessablePoints = (checks: Check[]): number =>
  checks
    .filter((c) => c.status !== 'unknown' && c.status !== 'info')
    .reduce((sum, c) => sum + c.points, 0);

export function scoreCategories(results: CategoryResult[]): {
  score: number;
  categories: ScoredCategory[];
} {
  let earnedWeight = 0;
  let totalWeight = 0;
  let incomplete = false;

  const categories = results.map((category): ScoredCategory => {
    const total = category.checks.reduce((sum, c) => sum + c.points, 0);
    const assessable = assessablePoints(category.checks);
    if (category.checks.some((c) => ['fail', 'partial', 'unknown'].includes(c.status))) {
      incomplete = true;
    }
    // Excluded unless at least half of the category could really be checked.
    if (assessable === 0 || assessable < total / 2) return { ...category, score: null };

    const earned = category.checks.reduce((sum, c) => sum + c.points * CREDIT[c.status], 0);
    const score = (earned / assessable) * category.weight;
    earnedWeight += score;
    totalWeight += category.weight;
    return { ...category, score: Math.round(score * 10) / 10 };
  });

  const raw = totalWeight ? Math.round((earnedWeight / totalWeight) * 100) : 0;
  // 100 is reserved for repositories where every check ran and passed.
  return { score: incomplete ? Math.min(raw, 99) : raw, categories };
}

export function gradeFor(score: number): string {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
}

export interface Recommendation {
  category: string;
  check: string;
  text: string;
  /** Approximate overall points gained by fixing it. */
  impact: number;
}

export function recommendations(categories: ScoredCategory[]): Recommendation[] {
  const assessed = categories.filter((c) => c.score !== null);
  const totalWeight = assessed.reduce((sum, c) => sum + c.weight, 0);
  return assessed
    .flatMap((category) =>
      category.checks
        .filter((c) => c.recommendation)
        .map((c) => ({
          category: category.id,
          check: c.id,
          text: c.recommendation!,
          impact:
            Math.round(
              ((c.points * (1 - CREDIT[c.status])) / assessablePoints(category.checks)) *
                (category.weight / totalWeight) *
                1000,
            ) / 10,
        })),
    )
    .sort((a, b) => b.impact - a.impact);
}

/** The score if every check that needed the GitHub API had passed. */
export function bestCaseScore(results: CategoryResult[]): number {
  return scoreCategories(
    results.map((category) =>
      category.id !== 'maintenance'
        ? category
        : {
            ...category,
            checks: category.checks.map((c) =>
              c.status === 'unknown' ? { ...c, status: 'pass' as const } : c,
            ),
          },
    ),
  ).score;
}
