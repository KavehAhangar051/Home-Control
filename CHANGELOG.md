# Changelog

All notable changes to Home Control Dashboard will be documented in this file. The project uses independent Semantic Versioning tracks for Dashboard and Native Android releases; see [VERSIONING.md](VERSIONING.md).

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Published release artefacts and exact source commits remain authoritative on [GitHub Releases](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases).

## [Unreleased]

### Added

- Project-wide MIT licence.
- Contribution and security policies.
- Structured issue forms and pull request template.
- Android installation and verification guide.
- Canonical agent-instruction map.

### Changed

- README navigation, CI status badges, contribution guidance, Android download guidance, and project media guidance.
- Android download page text now reflects persistent release signing and official checksum/provenance verification.

## [1.8.17] - 2026-12-05

### Changed

- Workflow draft-wire pointer updates now render independently from stable connection wires and signal particles, reducing repeated work while creating connections.

## [1.8.16] - 2026-12-05

### Changed

- Dashboard tab visibility is now synchronized through one document-level state and event.
- CSS animations and canvas render loops pause while the dashboard tab is hidden, then resume without resetting their visual phase.

## Published releases

Dashboard OTA and Native Android releases are maintained as separate histories:

- [All releases](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases)
- [Latest published release](https://github.com/KavehAhangar051/Home-Control-Dashboard/releases/latest)

Historical entries are not reconstructed here without verified release notes. New releases should add a dated section containing the exact release tag and a comparison link.
