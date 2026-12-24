import { check, passIf, type Check, type Context } from './types.js';

const DAY = 86_400_000;

export async function analyzeMaintenance({ metadata, now }: Context): Promise<Check[]> {
  if (!metadata.available) {
    const detail = `Not checked: ${metadata.reason}.`;
    return [
      check('maintenance.archived', 'Repository is active', 6, 'unknown', detail),
      check('maintenance.activity', 'Recent activity', 8, 'unknown', detail),
      check('maintenance.release', 'Releases', 4, 'unknown', detail),
      check('maintenance.description', 'Repository description', 2, 'unknown', detail),
    ];
  }
  const age = (date: string) => Math.floor((now.getTime() - Date.parse(date)) / DAY);
  const pushed = metadata.pushedAt ? age(metadata.pushedAt) : undefined;
  const release = metadata.latestReleaseAt;

  return [
    check(
      'maintenance.archived',
      'Repository is active',
      6,
      passIf(!metadata.archived),
      metadata.archived ? 'The repository is archived.' : 'The repository is not archived.',
      'Unarchive the repository or point users to a successor.',
    ),
    check(
      'maintenance.activity',
      'Recent activity',
      8,
      pushed === undefined ? 'unknown' : pushed <= 90 ? 'pass' : pushed <= 365 ? 'partial' : 'fail',
      pushed === undefined ? 'No push date available.' : `Last push ${pushed} day(s) ago.`,
      'Publish an update or state the maintenance status in the README.',
    ),
    check(
      'maintenance.release',
      'Releases',
      4,
      release === undefined
        ? 'unknown'
        : release === null
          ? 'fail'
          : age(release) <= 365
            ? 'pass'
            : 'partial',
      release === undefined
        ? 'Releases could not be read.'
        : release === null
          ? 'No published release.'
          : `Latest release ${age(release)} day(s) ago.`,
      'Publish a GitHub release at least once a year.',
    ),
    check(
      'maintenance.description',
      'Repository description',
      2,
      passIf(Boolean(metadata.description)),
      metadata.description ? 'A description is set.' : 'No repository description.',
      'Add a description in the repository "About" box.',
    ),
    check(
      'maintenance.issues',
      'Open issues',
      0,
      'info',
      metadata.hasIssues
        ? `${metadata.openIssues} open issues and pull requests. Not scored.`
        : 'Issues are disabled. Not scored.',
    ),
  ];
}
