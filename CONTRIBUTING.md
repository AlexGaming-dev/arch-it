[← README](https://github.com/AlexGaming-dev/arch-it/blob/main/README.md) · [Documentation](https://github.com/AlexGaming-dev/arch-it/blob/main/DOCUMENTATION.md) · [Contributing](https://github.com/AlexGaming-dev/arch-it/blob/main/CONTRIBUTING.md) · [Changelog](https://github.com/AlexGaming-dev/arch-it/blob/main/CHANGELOG.md) · [Security](https://github.com/AlexGaming-dev/arch-it/blob/main/SECURITY.md)
![Divider](https://raw.githubusercontent.com/AlexGaming-dev/arch-it/main/assets/divider.svg)

# Contributing to Arch-It

![Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-3F3F46?style=for-the-badge)
![.NET 8](https://img.shields.io/badge/.NET-8-92F507?style=for-the-badge)
![Pull requests](https://img.shields.io/badge/contributions-welcome-1E90C4?style=for-the-badge)

Thanks for helping improve Arch-It. Contributions are welcome for the Node.js and .NET tools, blueprint validation, tests, and documentation. Keep shared CLI behavior aligned across both implementations.

## Contribution path

| 1. Fork & Clone | 2. Branch | 3. Build & Test | 4. Pull Request |
| --- | --- | --- | --- |
| Fork `AlexGaming-dev/arch-it`, then clone your fork. | Create a focused branch from `main`. | Run the setup, test, and packaging commands below. | Describe the change, link related issues, and complete the checklist. |

```bash
git clone https://github.com/AlexGaming-dev/arch-it.git
cd arch-it
git switch -c feat/short-description
```

## Local development

CI uses Node.js 20 and .NET 8. The npm package supports Node.js 18 and later; use the CI versions locally when possible.

<details>
<summary>Node.js setup and tests</summary>

From the repository root:

```bash
npm ci
npm test
```

`npm test` runs the Node.js built-in test runner (`node --test`). Add focused cases for behavior changes and verify that errors, dry runs, and JSON output remain consistent.

</details>

<details>
<summary>.NET 8 setup and validation</summary>

From the repository root:

```bash
dotnet build dotnet/ArchIt.Tool/ArchIt.Tool.csproj --configuration Release
dotnet pack dotnet/ArchIt.Tool/ArchIt.Tool.csproj --configuration Release
```

The repository currently has no separate .NET test project. CI packs the tool after the Node.js tests pass.

</details>

> [!TIP]
> The [CI workflow](https://github.com/AlexGaming-dev/arch-it/blob/main/.github/workflows/ci.yml) runs `npm ci`, validates `blueprint.json`, runs `npm test`, and executes `dotnet pack dotnet/ArchIt.Tool/ArchIt.Tool.csproj --configuration Release`.

## Pull request checklist

- [ ] The change is focused and its behavior is described.
- [ ] Node.js tests pass with `npm test`.
- [ ] The .NET tool builds and packs successfully when affected.
- [ ] Both implementations preserve path validation, undo safety, and shared CLI behavior.
- [ ] User-facing options or blueprint behavior are documented.
- [ ] No unrelated generated files, credentials, or local artifacts are included.

## Style and commits

- Follow the surrounding code style and existing helpers.
- Keep dependencies minimal and explain any new dependency.
- Keep terminal output free of emoji and preserve `NO_COLOR`, `--no-color`, and redirected-output behavior.
- Use short, imperative commit subjects; prefixes such as `feat:`, `fix:`, and `docs:` are welcome but not required.
- Do not include secrets or personal data in examples, tests, or logs.

## Community standards

Participation is governed by the [Code of Conduct](https://github.com/AlexGaming-dev/arch-it/blob/main/CODE_OF_CONDUCT.md). Report security issues privately using the process in [SECURITY.md](https://github.com/AlexGaming-dev/arch-it/blob/main/SECURITY.md), not through a public issue.

## Release publishing

The [release workflow](https://github.com/AlexGaming-dev/arch-it/blob/main/.github/workflows/release.yml) runs when a GitHub Release is published. npmjs.org and NuGet.org publishing use Trusted Publishing (OIDC), so no `NPM_TOKEN` or `NUGET_API_KEY` repository secrets are required. Configure the npm and NuGet trusted publishers for this repository and workflow. GitHub Packages uses the job's `GITHUB_TOKEN`; `GH_PACKAGES_TOKEN` is an optional override.

![Divider](https://raw.githubusercontent.com/AlexGaming-dev/arch-it/main/assets/divider.svg)

© 2026 alexgamingdev. **alexgamingdev™** and its black-and-blue monogram logo are trademarks and intellectual property of Alexander Dennhoven.
