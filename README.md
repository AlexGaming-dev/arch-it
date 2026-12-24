![Arch-It hero banner](https://raw.githubusercontent.com/AlexGaming-dev/arch-it/main/assets/readme-banner.svg)

# Arch-It

**Blueprint in. Project out.**

Generate consistent project structures from reusable JSON blueprints. Preview or validate a plan first, then create the files with a Node.js CLI or native .NET 8 tool.

![npm 1.2.0](https://img.shields.io/badge/npm-v1.2.0-1E90C4?style=for-the-badge)
![NuGet 1.2.0](https://img.shields.io/badge/NuGet-v1.2.0-92F507?style=for-the-badge)
![Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-3F3F46?style=for-the-badge)
![.NET 8](https://img.shields.io/badge/.NET-8-3F3F46?style=for-the-badge)
![MIT License](https://img.shields.io/badge/license-MIT-1E90C4?style=for-the-badge)

![Section divider](https://raw.githubusercontent.com/AlexGaming-dev/arch-it/main/assets/divider.svg)

![Arch-It CLI demo](https://raw.githubusercontent.com/AlexGaming-dev/arch-it/main/assets/demo.svg)

![Section divider](https://raw.githubusercontent.com/AlexGaming-dev/arch-it/main/assets/divider.svg)

## Features

| | |
| --- | --- |
| **Blueprint-driven** — Define directories and text files in a reusable JSON file. | **Preview first** — `--dry-run` and `validate` inspect a plan without writing files. |
| **Safe undo** — Restore overwritten files and remove unchanged generated files. | **Two native CLIs** — Use the same `arch-it` command with Node.js or .NET 8. |

![Section divider](https://raw.githubusercontent.com/AlexGaming-dev/arch-it/main/assets/divider.svg)

## Quickstart

Install either package:

```bash
# npm · Node.js 18+
npm install --global @alexgamingdev/arch-it

# NuGet · .NET 8
dotnet tool install --global AlexGamingDev.ArchIt
```

Create a blueprint and preview it:

```bash
arch-it --blueprint ./templates/api.json --output ./generated --dry-run
arch-it validate ./templates/api.json --output ./generated
```

Generate the files, then undo the latest run if needed:

```bash
arch-it --blueprint ./templates/api.json --output ./generated
arch-it --undo --output ./generated
```

The npm package prints a compact welcome box only for interactive installs outside CI. NuGet has no post-install scripts; `arch-it --help` can show its terminal banner when stdout is interactive and `NO_COLOR` is unset.

![Section divider](https://raw.githubusercontent.com/AlexGaming-dev/arch-it/main/assets/divider.svg)

## Blueprint format

`structure` maps directory paths to filenames and string contents. `projectName` is optional and appears in JSON output.

```json
{
  "projectName": "basic-web-app",
  "structure": {
    "src": {
      "index.js": "console.log('App started');"
    },
    "public": {
      "index.html": "<main>Hello</main>"
    }
  }
}
```

Use `"."` for files at the output root. Arch-It rejects paths that escape the selected output directory and reserves `.arch-it-undo.json` for recovery data.

![Section divider](https://raw.githubusercontent.com/AlexGaming-dev/arch-it/main/assets/divider.svg)

## Command reference

| Option | Description |
| --- | --- |
| `[blueprint.json]` | Optional positional blueprint path; defaults to `./blueprint.json`. |
| `--blueprint <file>`, `-b <file>` | Select a blueprint explicitly. |
| `--output <directory>`, `-o <directory>` | Select the output directory; defaults to the current directory. |
| `--dry-run`, `-d` | Preview planned files without writing files or undo state. |
| `--validate`, `validate` | Validate blueprint structure and output paths without writing. |
| `--verbose`, `-v` | List each planned, generated, restored, or removed file. |
| `--json` | Emit one machine-readable result to stdout. |
| `--no-color` | Disable terminal colors and spinner animation. |
| `--undo` | Undo the latest generation run for the selected output directory. |
| `--help`, `-h` | Show usage. |

For the full blueprint rules, JSON schema, exit codes, and edge cases, see [DOCUMENTATION.md](https://github.com/AlexGaming-dev/arch-it/blob/main/DOCUMENTATION.md).

### Safe undo

Arch-It records the latest run in `.arch-it-undo.json` in the output directory. It restores overwritten files and removes generated files only when they have not changed since generation. If a generated file was edited, undo preserves it and keeps recovery history so the conflict can be resolved safely.

> [!CAUTION]
> The recovery file contains base64-encoded copies of overwritten files; it is **not encrypted**. Protect it like the original project data and do not remove it before undoing.

![Section divider](https://raw.githubusercontent.com/AlexGaming-dev/arch-it/main/assets/divider.svg)

## Project links

| Resource | Details |
| --- | --- |
| npm | `@alexgamingdev/arch-it` |
| NuGet | `AlexGamingDev.ArchIt` |
| GitHub Packages npm copy | `@alexgaming-dev/arch-it` |
| GitHub Packages NuGet copy | `AlexGamingDev.ArchIt` |
| Source and issues | [AlexGaming-dev/arch-it](https://github.com/AlexGaming-dev/arch-it) |
| Documentation | [CLI and blueprint reference](https://github.com/AlexGaming-dev/arch-it/blob/main/DOCUMENTATION.md) |
| Contributing | [Contribution guide](https://github.com/AlexGaming-dev/arch-it/blob/main/CONTRIBUTING.md) |
| Changelog | [Release notes](https://github.com/AlexGaming-dev/arch-it/blob/main/CHANGELOG.md) |
| Security | [Private vulnerability reporting](https://github.com/AlexGaming-dev/arch-it/blob/main/SECURITY.md) |
| Code of Conduct | [Community standards](https://github.com/AlexGaming-dev/arch-it/blob/main/CODE_OF_CONDUCT.md) |
| Website | [alexgaming.is-a.dev](https://alexgaming.is-a.dev) |
| License | [MIT](https://github.com/AlexGaming-dev/arch-it/blob/main/LICENSE) |

## About

<img src="https://raw.githubusercontent.com/AlexGaming-dev/arch-it/main/assets/logo.png" alt="Arch-It project logo" width="180">

![alexgamingdev profile logo](https://avatars.githubusercontent.com/u/261926466?s=160&u=d371ffa1b1c96b80b2914ce89ea825308398c5e3&v=4)

Alexander Dennhoven (`alexgamingdev`) is a software developer and content creator building great software and making tech easy to understand.

© 2026 alexgamingdev. **alexgamingdev™** and its black-and-blue monogram logo are trademarks and intellectual property of Alexander Dennhoven.
