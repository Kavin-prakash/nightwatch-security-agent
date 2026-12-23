# NightWatch | Night Shift security review

SonarQube tells you what was flagged. A developer still has to sort the findings, decide what to review first, prepare a focused change, and explain what passed. NightWatch automates that handoff for a sample .NET API as part of the WeMakeDevs Night Shift hackathon.

> [!CAUTION]
> **Local training use only.** `src/LegacyOps.Api` is deliberately vulnerable. Never deploy it, expose port 5080 beyond loopback, or run it with real secrets, production data or access to sensitive services. Preserve the `vulnerable-baseline` tag. See [SECURITY.md](SECURITY.md).

## What NightWatch automates

1. **Analyze.** A push to `main` triggers the GitHub Actions workflow on a self-hosted Windows runner. It builds the API and submits the baseline analysis to SonarQube Community running locally in Docker.
2. **Prioritize.** Starting NightWatch reads that analysis. Future AGI's Omega framework coordinates three AI agents. The **Analyst** classifies vulnerabilities, **Triage** assigns P1–P3 review priorities, and the **Reporter** recommends the first action. The coordinator validates the structured results between roles.
3. **Prepare a draft.** When requested, NightWatch applies reviewed replacements for supported findings in an isolated Git worktree. It builds the .NET candidate, runs targeted controller checks, and can publish the verified changes as a draft pull request for human review.
4. **Hand over.** The terminal summary or optional Discord dashboard shows the baseline gate, severity and priority counts, the recommended next action, and candidate verification. If a draft was published, the dashboard links directly to it.

**How we used Tirion.** Tirion was the coding agent in the IDE while building the integration. The `--tirion` runtime mode also uses headless Tirion prompts for the three Omega roles. The TypeScript candidate builder owns source changes through its reviewed catalog.

## Demonstrated result

[Draft PR #2](https://github.com/Kavin-prakash/nightwatch-security-agent/pull/2) proposes seven edits across three files. The local .NET build and targeted checks passed, and the Discord handover linked to that draft. The report highlighted four urgent findings and recommended reviewing data handling first.

The current release is a manual, single-run agent workflow. Scheduling, unattended six-hour execution, checkpoint recovery, and candidate SonarQube rescanning are future milestones. A proposed edit is tracked separately from a SonarQube-confirmed resolution, and a developer decides whether to merge.

## Repository layout

| Path | What lives there |
| --- | --- |
| [`src/LegacyOps.Api/`](src/LegacyOps.Api) | Database-free ASP.NET Core 9 sample API and its training inventory |
| [`agent/`](agent) | TypeScript command, Omega roles, SonarQube and Discord adapters, candidate builder, and tests |
| [`.github/workflows/build.yml`](.github/workflows/build.yml) | Windows runner build and baseline SonarQube analysis |
| [`SETUP.md`](SETUP.md) | Windows setup, live connection checks, and optional draft publication |

## First run: no credentials or live AI

From the repository root in PowerShell, with Node.js 22.18+ and npm:

```powershell
Set-Location .\agent
npm.cmd ci --ignore-scripts
npm.cmd run build
npm.cmd run nightshift:dry-run
```

The offline demo uses the Omega SDK with synthetic findings and scripted replies. Run `npm.cmd test` for the full suite, including temporary candidate checks that require .NET 9. Use the [agent reference](agent/README.md) for provider modes and command details.

## Manual workflow

After [setup](SETUP.md), choose **one** command from `agent/`. Each invocation starts a fresh run.

| PowerShell command | Effect |
| --- | --- |
| `npm.cmd run scan` | Read the latest local SonarQube results without AI. |
| `npm.cmd run nightshift -- --tirion` | Run the three AI roles and preview the dashboard locally. |
| `npm.cmd run nightshift -- --tirion --notify` | Also send one real Discord report. |
| `npm.cmd run nightshift -- --tirion --fix` | Prepare and check supported edits in an isolated worktree. No push. |

**Publishing is optional.** The following command can commit candidate changes, push a new branch, create a GitHub draft PR against `main`, and post the dashboard to Discord. Use it only with authorization to publish. It never merges.

```powershell
npm.cmd run nightshift -- --tirion --fix --draft --notify
```

For `--fix`, wait for SonarQube to finish analyzing the revision currently checked out. For `--draft`, the revision must also match remote `main`. Start with the local candidate command to inspect the changes before deciding whether to publish.

## About the demo API

LegacyOps is a database-free ASP.NET Core 9 backend. See the [seeded training inventory](src/LegacyOps.Api/vulnerabilities.json) for examples. The inventory records the scenarios included in the sample, while the report counts findings from an actual SonarQube analysis.

The API does **not** need to be running for NightWatch. For an isolated local demonstration only, use a separate PowerShell terminal at the repository root:

```powershell
dotnet restore .\src\LegacyOps.Api\LegacyOps.Api.csproj
dotnet run --project .\src\LegacyOps.Api\LegacyOps.Api.csproj --launch-profile http
```

The Development profile binds to `http://127.0.0.1:5080`. Visit `/` for the summary, `/health` for status or `/vulnerabilities` for the inventory. Stop with `Ctrl+C`. Keep the startup guard enabled. Do not exercise the [demo requests](src/LegacyOps.Api/LegacyOps.Api.http) on a machine with sensitive files or credentials, or point fetch endpoints at real internal services.
