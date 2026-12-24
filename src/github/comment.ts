import type { Client } from './metadata.js';

export const COMMENT_MARKER = '<!-- github-repo-health -->';

export interface EventContext {
  eventName: string;
  repo: { owner: string; repo: string };
  payload: {
    pull_request?: { number: number; head?: { repo?: { full_name?: string } | null } };
  };
}

/** Creates or updates one report comment. Returns what happened. */
export async function publishComment(
  client: Client,
  context: EventContext,
  markdown: string,
): Promise<string> {
  const pull = context.payload.pull_request;
  const { owner, repo } = context.repo;
  if (context.eventName !== 'pull_request' || !pull) {
    return 'skipped: comments are only posted for pull_request events';
  }
  if (pull.head?.repo?.full_name?.toLowerCase() !== `${owner}/${repo}`.toLowerCase()) {
    return 'skipped: pull request from a fork, where the token is read-only';
  }

  const body = `${COMMENT_MARKER}\n${markdown}`.slice(0, 65_000);
  const comments = await client.paginate(client.rest.issues.listComments, {
    owner,
    repo,
    issue_number: pull.number,
    per_page: 100,
  });
  const previous = comments.find(
    (c) => c.user?.login === 'github-actions[bot]' && c.body?.startsWith(COMMENT_MARKER),
  );
  if (previous) {
    await client.rest.issues.updateComment({ owner, repo, comment_id: previous.id, body });
    return 'updated';
  }
  await client.rest.issues.createComment({ owner, repo, issue_number: pull.number, body });
  return 'created';
}
