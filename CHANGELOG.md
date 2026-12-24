[← README](https://github.com/AlexGaming-dev/arch-it/blob/main/README.md) · [Documentation](https://github.com/AlexGaming-dev/arch-it/blob/main/DOCUMENTATION.md) · [Contributing](https://github.com/AlexGaming-dev/arch-it/blob/main/CONTRIBUTING.md) · [Changelog](https://github.com/AlexGaming-dev/arch-it/blob/main/CHANGELOG.md) · [Security](https://github.com/AlexGaming-dev/arch-it/blob/main/SECURITY.md)
![Divider](https://raw.githubusercontent.com/AlexGaming-dev/arch-it/main/assets/divider.svg)

# Changelog

![Keep a Changelog](https://img.shields.io/badge/changelog-Keep%20a%20Changelog-3F3F46?style=for-the-badge)
![Version 1.2.0](https://img.shields.io/badge/version-1.2.0-1E90C4?style=for-the-badge)
![Updated 2026.12.24](https://img.shields.io/badge/updated-2026.12.24-92F507?style=for-the-badge)

Notable changes to Arch-It are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

> [!NOTE]
> Version `1.2.0` is the current package version and remains **pending review / unpublished**. The date badge records this changelog update, not a release date.

## [1.2.0] — Pending review

### Added

- **Dry run:** Preview planned files with `--dry-run` / `-d`.
- **Blueprint validation:** Check structure and output paths without writes using `validate` / `--validate`.
- **Verbose output and JSON:** Inspect per-file actions or consume generation and undo results in scripts.
- **Interactive branding:** Add terminal help banners and a CI-/TTY-guarded npm welcome message.
- **Release publishing:** Publish npmjs.org and NuGet.org packages, then publish copies to GitHub Packages when a GitHub Release is published.

### Changed

- **CLI experience:** Replace emoji output with grouped, color-aware summaries and support `NO_COLOR`, `--no-color`, and redirected output.
- **Documentation:** Align the README, reference, community files, and package contents.

### Fixed

- **Undo safety:** Preserve generated files changed after generation and keep recovery state for retry.
- **Path safety:** Reject blueprint paths that escape the selected output directory.

### Security

- No security fixes are included in this pending review entry.

![Divider](https://raw.githubusercontent.com/AlexGaming-dev/arch-it/main/assets/divider.svg)

© 2026 alexgamingdev. **alexgamingdev™** and its black-and-blue monogram logo are trademarks and intellectual property of Alexander Dennhoven.
