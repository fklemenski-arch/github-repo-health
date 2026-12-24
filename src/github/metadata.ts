import type { getOctokit } from '@actions/github';
import type { Metadata } from '../analyzers/types.js';

export type Client = ReturnType<typeof getOctokit>;

interface RequestError {
  status?: number;
  response?: { headers?: Record<string, string | undefined> };
}

/** Error text is never forwarded, so nothing sensitive can reach the logs or report. */
export function describeError(error: unknown): string {
  const { status, response } = (error ?? {}) as RequestError;
  const headers = response?.headers ?? {};
  const limited = headers['x-ratelimit-remaining'] === '0' || headers['retry-after'] !== undefined;
  if (status === 429 || (status === 403 && limited)) return 'GitHub API rate limit reached';
  return status ? `GitHub API returned HTTP ${status}` : 'GitHub API request failed or timed out';
}

export async function fetchMetadata(
  client: Client | undefined,
  owner: string,
  repo: string,
): Promise<Metadata> {
  if (!client || !owner || !repo) {
    return { available: false, reason: 'no GitHub token or repository context' };
  }
  let data;
  try {
    ({ data } = await client.rest.repos.get({ owner, repo }));
  } catch (error) {
    return { available: false, reason: describeError(error) };
  }

  let latestReleaseAt: string | null | undefined;
  try {
    const release = await client.rest.repos.getLatestRelease({ owner, repo });
    latestReleaseAt = release.data.published_at;
  } catch (error) {
    latestReleaseAt = (error as RequestError).status === 404 ? null : undefined;
  }

  return {
    available: true,
    archived: data.archived,
    pushedAt: data.pushed_at,
    openIssues: data.open_issues_count,
    hasIssues: data.has_issues,
    description: data.description,
    latestReleaseAt,
  };
}
