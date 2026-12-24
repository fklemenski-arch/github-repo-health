# Security Policy

## Supported versions

The latest `v1` release.

## Reporting a vulnerability

Please do not open a public issue. Use **Security → Report a vulnerability** on this repository
(maintainers: enable "Private vulnerability reporting" in the repository settings).
Include the affected version, steps to reproduce and the impact.

## Threat model

Everything in the analyzed repository, including file names, contents and metadata, is untrusted.
The Action reads it and never runs it. The workflow author and the runner are trusted.

## Known advisories

`npm audit` reports moderate denial-of-service advisories in `minimatch` and `glob`, pulled in by
`@actions/artifact`. They concern hostile glob patterns or cancellation; this Action passes only
its own three report paths to the uploader. Revisit when upstream updates.
