import { describe, expect, it } from 'vitest';
import { parseInputs } from '../src/inputs.js';

const read = (values: Record<string, string>) => (name: string) => values[name] ?? '';

describe('parseInputs', () => {
  it('applies defaults', () => {
    expect(parseInputs(read({}))).toMatchObject({
      failBelow: 0,
      reportFormat: 'both',
      uploadReport: true,
      commentOnPr: false,
      enabled: { documentation: true, maintenance: true },
    });
  });

  it('accepts explicit values', () => {
    const inputs = parseInputs(
      read({ 'fail-on-score-below': '50', 'analyze-testing': 'False', 'report-format': 'json' }),
    );
    expect(inputs.failBelow).toBe(50);
    expect(inputs.enabled.testing).toBe(false);
    expect(inputs.reportFormat).toBe('json');
  });

  it.each([
    ['fail-on-score-below', '101'],
    ['fail-on-score-below', '-1'],
    ['fail-on-score-below', 'abc'],
    ['fail-on-score-below', '1e1'],
    ['analyze-cicd', 'yes'],
    ['comment-on-pr', '1'],
    ['report-format', 'html'],
  ])('rejects %s=%s', (name, value) => {
    expect(() => parseInputs(read({ [name]: value }))).toThrow(name);
  });
});
