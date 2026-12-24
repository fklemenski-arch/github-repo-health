# GitHub Repo Health

A GitHub Action that scores your repository from 0 to 100 and tells you what to fix first.
It runs entirely on your runner: no API keys, no external services, no subscription.

## Features

- Checks documentation, structure, testing, CI/CD, dependencies and maintenance
- Transparent scoring: every point comes from a named check
- Markdown report in the job summary, plus JSON and an SVG badge as an artifact
- Optional quality gate and pull request comment
- Never installs, imports or executes anything from the analyzed repository

## Installation and quick start

Create `.github/workflows/repo-health.yml`. Replace `YOUR_USERNAME` with the GitHub account that
publishes the Action.

```yaml
name: Repository Health

on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  health:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - name: Analyze repository
        uses: YOUR_USERNAME/github-repo-health@v1
        with:
          fail-on-score-below: 50
```

Self-hosted runners need version 2.327.1 or newer (Node 24).

## Usage

### Inputs

| Input                   | Default               | Description                                                              |
| ----------------------- | --------------------- | ------------------------------------------------------------------------ |
| `fail-on-score-below`   | `0`                   | Fail the step below this score. Whole number 0-100; `0` disables.        |
| `analyze-documentation` | `true`                | Include the documentation category.                                      |
| `analyze-testing`       | `true`                | Include the testing category.                                            |
| `analyze-cicd`          | `true`                | Include the CI/CD category.                                              |
| `analyze-dependencies`  | `true`                | Include the dependencies category.                                       |
| `analyze-maintenance`   | `true`                | Include maintenance (uses the GitHub API).                               |
| `report-format`         | `both`                | `markdown`, `json` or `both`. The summary and badge are always produced. |
| `upload-report`         | `true`                | Upload report files as artifact `repo-health-report-<job id>`.           |
| `comment-on-pr`         | `false`               | Post or update one comment on same-repository pull requests.             |
| `github-token`          | `${{ github.token }}` | Used for repository metadata and comments.                               |

Repository structure is always analyzed. Disabling categories changes what the score means, so
compare scores only between runs with the same settings.

### Outputs

| Output           | Description                                           |
| ---------------- | ----------------------------------------------------- |
| `score`          | 0-100                                                 |
| `grade`          | A (90+), B (80+), C (70+), D (60+), F                 |
| `report-path`    | Markdown report path, empty for `report-format: json` |
| `json-path`      | JSON report path, empty for `report-format: markdown` |
| `findings-count` | Failed or partially passed checks                     |

```yaml
- id: health
  uses: YOUR_USERNAME/github-repo-health@v1
- run: echo "Score $SCORE ($GRADE)"
  env:
    SCORE: ${{ steps.health.outputs.score }}
    GRADE: ${{ steps.health.outputs.grade }}
```

### Pull request comments

Off by default. Enable them and grant the one extra permission:

```yaml
permissions:
  contents: read
  pull-requests: write
# ...
        with:
          comment-on-pr: true
```

Forked pull requests are skipped because their token is read-only. Do not switch to
`pull_request_target` to get around this. A failed comment is a warning, never a failure.

## Scoring methodology

| Category      | Weight | Checks (points)                                                                                                                           |
| ------------- | -----: | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Documentation |     20 | README (6), 1500+ characters (3, half from 500), install (3), usage (3), contributing (2), license (2), organisation (1)                  |
| Structure     |     15 | source folders (4, half with 6-15 root source files), .gitignore (3), manifest (3), lint/editor config (2), no .env, keys or OS files (3) |
| Testing       |     20 | test files (11), known framework (5), test command or config (4)                                                                          |
| CI/CD         |     15 | CI present (5, half for non-GitHub CI), tests run in CI (4), explicit permissions (3), no risky or broken workflow config (3)             |
| Dependencies  |     10 | manifest (2), lockfile or exact pins (4), valid JSON manifests (2), Dependabot or Renovate (2)                                            |
| Maintenance   |     20 | not archived (6), pushed within 90 days (8, half within a year), release within a year (4, half if older), description (2)                |

- Each check is `pass` (full), `partial` (half), `fail` (none) or `unknown`.
- `unknown` checks earn nothing and are left out of the category's maximum.
- A category with less than half of its points checkable is **not assessed** and left out of the total.
- Category points = earned / checkable points × weight.
- Overall = sum of assessed category points / sum of their weights × 100.
- **100 is only possible if every enabled check ran and passed.** Otherwise the maximum is 99.

Open issue counts and coverage reports are shown but not scored.

## Example report

This is real output from running the Action on this project without a token:

### Repository Health: YOUR\_USERNAME/github-repo-health

**Score: 99/100 · Grade A**

Excellent: the usual health signals are in place.

Analyzed at 2026-12-24T12:29:20.136Z

#### Category breakdown

| Category             |  Points |              |
| -------------------- | ------: | ------------ |
| Documentation        | 20 / 20 | ██████████   |
| Repository structure | 15 / 15 | ██████████   |
| Testing              | 20 / 20 | ██████████   |
| CI/CD                | 15 / 15 | ██████████   |
| Dependencies         | 10 / 10 | ██████████   |
| Maintenance          |       – | Not assessed |

#### Problems

- None.

#### Recommendations

Nothing to recommend.

## Security

- Repository content is treated as untrusted data. It is read, never executed.
- Symlinks are never followed. Only files found by the scan can be opened.
- If the GitHub API fails, the threshold only fails the step when even full maintenance marks
  would not reach it.
- Limits: 20,000 files, 12 folder levels, 512 KiB per file.
- Text from the repository is escaped before it reaches reports or comments.
- The token is masked and API error text is never printed. API requests time out.
- Reports are written to the runner's temp folder, not your checkout.
- Network use: the GitHub API and, if enabled, GitHub's artifact service.

### Limitations

- These are heuristics. A high score does not prove code quality or security.
- Test coverage is not measured.
- Detection is strongest for JavaScript, Python, Go, Rust and Java.
- `node_modules`, `vendor`, `dist`, `build`, `target`, `out` and virtual environments are skipped.
- The file checks see the checkout, including files created by earlier steps. Run it right after checkout.
- Artifact upload does not work on GitHub Enterprise Server.

See [SECURITY.md](SECURITY.md) to report a vulnerability.

## FAQ

**Does my code leave the runner?** No. Only the report files are uploaded, to your own workflow run.

**Why is maintenance "not assessed"?** The API was unavailable (no token, rate limit) or the category is disabled.

**My library has no lockfile on purpose.** You will lose those points; the report says which manifest.

**Do I get a live badge?** No. The SVG is a static snapshot in the artifact. Nothing is hosted.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE), chosen because it is short, permissive and widely understood.
