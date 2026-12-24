import { describe, expect, it, vi } from 'vitest';
import { publishComment, COMMENT_MARKER } from '../src/github/comment.js';
import { fetchMetadata } from '../src/github/metadata.js';

const ok = {
  archived: false,
  pushed_at: '2026-01-01T00:00:00Z',
  open_issues_count: 2,
  has_issues: true,
  description: null,
};
const failure = (status: number, headers: Record<string, string> = {}) =>
  Object.assign(new Error('boom ghs_secret'), { status, response: { headers } });
const api = (get: unknown, release: unknown) =>
  ({ rest: { repos: { get, getLatestRelease: release } } }) as never;

describe('fetchMetadata', () => {
  it('maps repository data and treats 404 release as none', async () => {
    const result = await fetchMetadata(
      api(
        async () => ({ data: ok }),
        async () => Promise.reject(failure(404)),
      ),
      'o',
      'r',
    );
    expect(result).toMatchObject({ available: true, openIssues: 2, latestReleaseAt: null });
  });

  it('explains rate limits without leaking the error text', async () => {
    const result = await fetchMetadata(
      api(async () => Promise.reject(failure(403, { 'x-ratelimit-remaining': '0' })), vi.fn()),
      'o',
      'r',
    );
    expect(result).toEqual({ available: false, reason: 'GitHub API rate limit reached' });
  });

  it('leaves releases unknown on other errors', async () => {
    const result = await fetchMetadata(
      api(
        async () => ({ data: ok }),
        async () => Promise.reject(failure(500)),
      ),
      'o',
      'r',
    );
    expect(result).toMatchObject({ available: true, latestReleaseAt: undefined });
  });

  it('is unavailable without a client', async () => {
    expect(await fetchMetadata(undefined, 'o', 'r')).toMatchObject({ available: false });
  });
});

describe('publishComment', () => {
  const event = (head: string) => ({
    eventName: 'pull_request',
    repo: { owner: 'o', repo: 'r' },
    payload: { pull_request: { number: 7, head: { repo: { full_name: head } } } },
  });
  const client = (comments: unknown[]) => {
    const issues = { listComments: vi.fn(), createComment: vi.fn(), updateComment: vi.fn() };
    return {
      issues,
      api: { rest: { issues }, paginate: vi.fn(async () => comments) } as never,
    };
  };

  it('creates a comment on same-repository pull requests', async () => {
    const { api, issues } = client([]);
    expect(await publishComment(api, event('o/r'), 'body')).toBe('created');
    expect(issues.createComment).toHaveBeenCalledOnce();
  });

  it('updates only its own earlier comment', async () => {
    const { api, issues } = client([
      { id: 1, body: COMMENT_MARKER, user: { login: 'someone' } },
      { id: 2, body: COMMENT_MARKER, user: { login: 'github-actions[bot]' } },
    ]);
    expect(await publishComment(api, event('o/r'), 'body')).toBe('updated');
    expect(issues.updateComment.mock.calls[0]?.[0]).toMatchObject({ comment_id: 2 });
  });

  it('skips forks and other events', async () => {
    const { api, issues } = client([]);
    expect(await publishComment(api, event('fork/r'), 'b')).toContain('fork');
    expect(
      await publishComment(api, { ...event('o/r'), eventName: 'pull_request_target' }, 'b'),
    ).toContain('skipped');
    expect(issues.createComment).not.toHaveBeenCalled();
  });
});
