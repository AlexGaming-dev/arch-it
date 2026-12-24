[← README](https://github.com/AlexGaming-dev/arch-it/blob/main/README.md) · [Documentation](https://github.com/AlexGaming-dev/arch-it/blob/main/DOCUMENTATION.md) · [Contributing](https://github.com/AlexGaming-dev/arch-it/blob/main/CONTRIBUTING.md) · [Changelog](https://github.com/AlexGaming-dev/arch-it/blob/main/CHANGELOG.md) · [Security](https://github.com/AlexGaming-dev/arch-it/blob/main/SECURITY.md)
![Divider](https://raw.githubusercontent.com/AlexGaming-dev/arch-it/main/assets/divider.svg)

# Arch-It documentation

![Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-3F3F46?style=for-the-badge)
![.NET 8](https://img.shields.io/badge/.NET-8-92F507?style=for-the-badge)
![Version 1.2.0](https://img.shields.io/badge/version-1.2.0-1E90C4?style=for-the-badge)

## Contents

- [Quick start](https://github.com/AlexGaming-dev/arch-it/blob/main/DOCUMENTATION.md#quick-start)
- [Generation flow](https://github.com/AlexGaming-dev/arch-it/blob/main/DOCUMENTATION.md#generation-flow)
- [CLI reference](https://github.com/AlexGaming-dev/arch-it/blob/main/DOCUMENTATION.md#cli-reference)
- [Blueprint format](https://github.com/AlexGaming-dev/arch-it/blob/main/DOCUMENTATION.md#blueprint-format)
- [Output and exit codes](https://github.com/AlexGaming-dev/arch-it/blob/main/DOCUMENTATION.md#output-and-exit-codes)
- [Undo and edge cases](https://github.com/AlexGaming-dev/arch-it/blob/main/DOCUMENTATION.md#undo-and-edge-cases)

Arch-It generates files from a JSON blueprint. The Node.js package and .NET global tool share the same command syntax and blueprint behavior.

## Quick start

| Package | Requirements | Install |
| --- | --- | --- |
| npmjs.org: `@alexgamingdev/arch-it` | Node.js 18+ | `npm install --global @alexgamingdev/arch-it` |
| GitHub Packages npm: `@alexgaming-dev/arch-it` | Node.js 18+ and registry authentication | Configure `@alexgaming-dev` to use `https://npm.pkg.github.com`, then install the package. |
| NuGet.org / GitHub Packages: `AlexGamingDev.ArchIt` | .NET 8; GitHub registry authentication for GitHub Packages | `dotnet tool install --global AlexGamingDev.ArchIt` (NuGet.org) |

Create or choose a blueprint, preview it, validate it, then generate:

```console
arch-it --blueprint ./templates/api.json --output ./generated --dry-run
arch-it validate ./templates/api.json --output ./generated
arch-it --blueprint ./templates/api.json --output ./generated
arch-it --undo --output ./generated
```

CI uses Node.js 20 and .NET 8 in the [CI workflow](https://github.com/AlexGaming-dev/arch-it/blob/main/.github/workflows/ci.yml). It runs `npm ci`, validates the example blueprint, runs `npm test`, and packs `dotnet/ArchIt.Tool/ArchIt.Tool.csproj` in Release configuration.

When a GitHub Release is published, the [release workflow](https://github.com/AlexGaming-dev/arch-it/blob/main/.github/workflows/release.yml) publishes to npmjs.org and NuGet.org using Trusted Publishing (OIDC), then publishes the GitHub Packages copies. No `NPM_TOKEN` or `NUGET_API_KEY` repository secrets are required. GitHub Packages uses `GITHUB_TOKEN`, with `GH_PACKAGES_TOKEN` as an optional override.

## Generation flow

```mermaid
flowchart TD
    A[Read JSON blueprint] --> B[Validate structure and file contents]
    B --> C[Resolve output paths and reject escapes]
    C --> D[Build file plan]
    D --> E{Validate or dry run?}
    E -- Yes --> F[Report plan; write nothing]
    E -- No --> G[Write latest undo state]
    G --> H[Create folders and generate files]
    F --> I[Summary or JSON]
    H --> I
    I --> J[Optional arch-it --undo]
    J --> K[Restore overwritten files; remove unchanged generated files]
```

> [!TIP]
> Run `arch-it --dry-run` before generation when the output directory contains files you may want to preserve. Use `arch-it validate` for a no-write structural check.

## CLI reference

| Option | Alias / command | Behavior |
| --- | --- | --- |
| `[blueprint.json]` | — | Optional positional blueprint path; defaults to `./blueprint.json`. |
| `--blueprint <file>` | `-b <file>` | Select a blueprint explicitly. |
| `--output <directory>` | `-o <directory>` | Select the output directory; defaults to the current directory. |
| `--dry-run` | `-d` | Preview planned files without creating folders, writing files, or saving undo state. |
| `--validate` | `validate` | Validate blueprint structure and target paths without changing the filesystem. |
| `--verbose` | `-v` | List each planned, generated, restored, removed, or conflicting path. |
| `--json` | — | Emit one JSON result on stdout without colors or animation. |
| `--no-color` | — | Disable terminal colors and spinner animation. |
| `--undo` | — | Undo the latest generation run for the output directory. |
| `--help` | `-h` | Show usage. |

`--undo` cannot be combined with a blueprint path, `--dry-run`, or `--validate`. `--dry-run` and `--validate` are mutually exclusive. Either mode can be combined with `--verbose`, `--json`, and `--no-color`.

Colors and the Braille spinner are limited to an interactive terminal. `NO_COLOR`, `--no-color`, JSON output, and redirected stdout disable them. The spinner appears while reading a blueprint and while generating at least ten files.

Help displays the ASCII banner only on an interactive terminal when `NO_COLOR` is unset. At terminal widths below 65 columns, it uses a one-line version header instead.

## Blueprint format

The top level must be a JSON object with a `structure` object. The optional `projectName` is a display name. Each `structure` property maps a directory path to an object of filenames and string contents.

| Field | Required | Description |
| --- | --- | --- |
| `projectName` | No | Name reported in structured output; defaults to `project`. |
| `structure` | Yes | Object mapping directory paths to filename/content objects. |
| File content | Yes | Each file value must be a string. |

<details>
<summary>Complete blueprint example</summary>

```json
{
  "projectName": "basic-web-app",
  "structure": {
    ".": {
      "README.md": "# Basic Web App"
    },
    "src": {
      "index.js": "console.log('App started');",
      "utils.js": "// Utility functions"
    },
    "public": {
      "index.html": "<main>Hello</main>"
    }
  }
}
```

Use `"."` for files at the output root. Directory keys can contain nested paths such as `"src/internal"`.

</details>

> [!IMPORTANT]
> Blueprint paths are resolved inside the selected output directory. Paths that escape it are rejected. `.arch-it-undo.json` is reserved and cannot be generated by a blueprint.

## Output and exit codes

| Output mode | Result |
| --- | --- |
| Default | Compact file totals grouped by directory. |
| `--verbose` | Per-file planned, generated, restored, removed, and conflict details. |
| `--json` generation | `command`, `version`, `projectName`, `outputDirectory`, `dryRun`, `valid`, `durationMs`, `summary`, `groups`, `files`, `conflicts`. |
| `--json` undo | `command`, `version`, `durationMs`, `summary`, `files`, `conflicts`. |
| `--json` error | `command`, `version`, `error`. |

Generation `summary` contains `planned`, `created`, `overwritten`, and `conflicts`. Each `files` entry contains a relative `path` and an `action` (`create` or `overwrite`). Undo results report `restored`, `removed`, `unchanged`, and `conflicts`.

| Exit code | Meaning |
| --- | --- |
| `0` | Help displayed, blueprint validated, dry run completed, generation completed, or undo completed without conflicts. |
| `1` | Invalid options/blueprint, I/O error, or one or more unresolved undo conflicts. |

## Undo and edge cases

Arch-It stores the latest generation state in `.arch-it-undo.json` under the output directory. Overwritten file contents are stored as base64; this is **not encryption**. Only the latest run is recoverable.

| Case | Behavior |
| --- | --- |
| Existing output file | Generation overwrites it and records its original bytes for undo. |
| Generated file changed after the run | Undo preserves the edit, reports a conflict, returns exit code `1`, and retains recovery history. |
| Generated file unchanged | Undo removes it if it did not exist before, or restores its previous contents. |
| `--dry-run` or `validate` | No output folders, generated files, or undo history are written. |
| Empty structure | No files are generated; no undo state is written unless a new output directory itself is required. |
| Later generation | Replaces the previous undo state after validating it; older runs are not retained. |

![Divider](https://raw.githubusercontent.com/AlexGaming-dev/arch-it/main/assets/divider.svg)

© 2026 alexgamingdev. **alexgamingdev™** and its black-and-blue monogram logo are trademarks and intellectual property of Alexander Dennhoven.
