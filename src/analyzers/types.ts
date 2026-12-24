import type { Repository } from '../fs/repository.js';

export type CategoryId =
  'documentation' | 'structure' | 'testing' | 'cicd' | 'dependencies' | 'maintenance';

export type Status = 'pass' | 'partial' | 'fail' | 'unknown' | 'info';

export interface Check {
  id: string;
  title: string;
  /** Maximum points inside the category. Zero for informational checks. */
  points: number;
  status: Status;
  detail: string;
  recommendation?: string;
}

export interface CategoryResult {
  id: CategoryId;
  title: string;
  weight: number;
  checks: Check[];
}

export type Metadata =
  | { available: false; reason: string }
  | {
      available: true;
      archived: boolean;
      pushedAt: string | null;
      openIssues: number;
      hasIssues: boolean;
      description: string | null;
      /** null: no release exists. undefined: releases could not be read. */
      latestReleaseAt: string | null | undefined;
    };

export interface Context {
  repo: Repository;
  metadata: Metadata;
  now: Date;
}

export function check(
  id: string,
  title: string,
  points: number,
  status: Status,
  detail: string,
  recommendation?: string,
): Check {
  const needsAdvice = status === 'fail' || status === 'partial';
  return {
    id,
    title,
    points,
    status,
    detail,
    ...(needsAdvice && recommendation ? { recommendation } : {}),
  };
}

export const passIf = (condition: boolean): Status => (condition ? 'pass' : 'fail');

export const basename = (file: string): string => file.slice(file.lastIndexOf('/') + 1);

export const findFiles = (files: string[], pattern: RegExp): string[] =>
  files.filter((file) => pattern.test(file));

export function parseJson(text: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
    return isRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
