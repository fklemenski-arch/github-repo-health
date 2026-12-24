# Contributing

Bug reports and pull requests are welcome. For larger changes, open an issue first.

## Setup

Requires Node 24 or newer.

```sh
npm ci
npm run all
```

`npm run all` checks formatting, lints, type checks, builds `dist/` and runs the tests.

## Rules

- Write a failing test first. Tests use temporary fixture repositories, never live ones.
- Commit the rebuilt `dist/` with every source or dependency change. CI checks this.
- Never execute or import anything from the analyzed repository.
- A new check needs a stable id, a recommendation and an update to the README scoring table.

## Layout

| Path             | Purpose                                           |
| ---------------- | ------------------------------------------------- |
| `src/analyzers/` | One file per category, plus weights in `index.ts` |
| `src/scoring.ts` | Score, grade and recommendations                  |
| `src/report/`    | Markdown, JSON, SVG and text escaping             |
| `src/github/`    | API metadata and pull request comments            |
| `src/fs/`        | Safe repository scanning                          |

## Releasing

1. Update the version in `package.json` (`npm version 1.0.1 --no-git-tag-version`) and `CHANGELOG.md`.
2. Run `npm run all`, commit everything including `dist/`, and merge to `main`.
3. In GitHub: **Actions → Release → Run workflow**, enter `v1.0.1`.
4. Review the draft under **Releases**, then publish it. This creates the tag.
5. Move the major tag:

```sh
git fetch --tags
git tag -f v1 v1.0.1
git push -f origin v1
```
