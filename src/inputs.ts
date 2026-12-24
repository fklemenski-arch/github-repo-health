import { z } from 'zod';
import type { Enabled } from './analyzers/index.js';

export interface Inputs {
  failBelow: number;
  enabled: Enabled;
  reportFormat: 'markdown' | 'json' | 'both';
  uploadReport: boolean;
  commentOnPr: boolean;
}

const boolean = (fallback: 'true' | 'false') =>
  z
    .string()
    .transform((value) => value.trim().toLowerCase() || fallback)
    .pipe(z.enum(['true', 'false']))
    .transform((value) => value === 'true');

const schema = z.object({
  'fail-on-score-below': z
    .string()
    .transform((value) => value.trim() || '0')
    .pipe(z.string().regex(/^\d{1,3}$/))
    .transform(Number)
    .pipe(z.number().max(100)),
  'analyze-documentation': boolean('true'),
  'analyze-testing': boolean('true'),
  'analyze-cicd': boolean('true'),
  'analyze-dependencies': boolean('true'),
  'analyze-maintenance': boolean('true'),
  'report-format': z
    .string()
    .transform((value) => value.trim().toLowerCase() || 'both')
    .pipe(z.enum(['markdown', 'json', 'both'])),
  'upload-report': boolean('true'),
  'comment-on-pr': boolean('false'),
});

export function parseInputs(getInput: (name: string) => string): Inputs {
  const raw = Object.fromEntries(Object.keys(schema.shape).map((name) => [name, getInput(name)]));
  const result = schema.safeParse(raw);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
    throw new Error(`Invalid value for input(s): ${names.join(', ')}. See the README.`);
  }
  const value = result.data;
  return {
    failBelow: value['fail-on-score-below'],
    enabled: {
      documentation: value['analyze-documentation'],
      testing: value['analyze-testing'],
      cicd: value['analyze-cicd'],
      dependencies: value['analyze-dependencies'],
      maintenance: value['analyze-maintenance'],
    },
    reportFormat: value['report-format'],
    uploadReport: value['upload-report'],
    commentOnPr: value['comment-on-pr'],
  };
}
