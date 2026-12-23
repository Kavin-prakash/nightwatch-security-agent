# NightWatch | Night Shift security review

SonarQube tells you what was flagged. A developer still has to sort the findings, decide what to review first, prepare a focused change, and explain what passed. NightWatch automates that handoff for a sample .NET API as part of the WeMakeDevs Night Shift hackathon.

[SonarQube Cloud main analysis](https://sonarcloud.io/summary/overall?id=Kavin-prakash_nightwatch-security-agent&branch=main) · [Windows setup](SETUP.md) · [Run log guide](runs/logs/README.md)

> [!CAUTION]
> **Local training use only.** `src/LegacyOps.Api` is deliberately vulnerable. Never deploy it, expose port 5080 beyond loopback, or run it with real secrets, production data or access to sensitive services. Preserve the `vulnerable-baseline` tag. See [SECURITY.md](SECURITY.md).

## What NightWatch automates

1. **Collect.** GitHub Actions builds the API and uploads analysis to the configured SonarQube server. The scheduled agent reads the public Cloud analysis for `main`. The manual remediation path reads the configured local Docker SonarQube baseline.
2. **Prioritize.** Future AGI’s Omega framework coordinates three AI agents. The **Analyst** classifies findings, **Triage** uses those categories to assign P1–P3 priorities, and the **Reporter** recommends what to review first. Each validated result becomes input for the next role. If the scanner reports zero vulnerabilities, NightWatch records that triage was skipped.
3. **Prepare a draft.** When requested, NightWatch applies reviewed replacements for supported findings in an isolated Git worktree, builds the .NET candidate, and runs targeted checks. It can publish a draft PR with a sanitized run log in **Files changed**. A developer reviews the candidate before merging.
4. **Hand over.** Discord shows the baseline gate, severity and priority counts, and what needs attention. A fix report links to its draft PR. For a scheduled handover with zero vulnerabilities, NightWatch publishes a sanitized evidence file on `main` and links to it in Discord.

**How we used Tirion.** Tirion was the coding agent in the IDE while building the integration. The `--tirion` runtime mode also uses headless Tirion prompts for the three Omega roles. The TypeScript candidate builder owns source changes through its reviewed catalog.

## Demonstrated result

- [Draft PR #2](https://github.com/Kavin-prakash/nightwatch-security-agent/pull/2) proposes seven edits across three files. Local .NET checks passed. The Discord handover linked to the draft, highlighted four urgent findings, and recommended reviewing data handling first.
- [Scheduled retest evidence](runs/evidence/retest-2026-12-23.md) records a passing Cloud gate with two open issues and zero vulnerabilities. The local log confirmed that Discord received a report linking to this file.

**Recovery and verification limits.** Task Scheduler can continue at the next collection slot and use the latest completed result for the morning report. Resuming an interrupted agent role in the same run is future work. The short retest does not establish six hours of unattended work. The draft shows local checks, and candidate SonarQube rescanning is a separate verification step.

## Repository layout

| Path | What lives there |
| --- | --- |
| [`src/LegacyOps.Api/`](src/LegacyOps.Api) | Database-free ASP.NET Core 9 sample API and its training inventory |
| [`agent/`](agent) | TypeScript command, Omega roles, SonarQube and Discord adapters, candidate builder, and tests |
| [`.github/workflows/build.yml`](.github/workflows/build.yml) | Windows runner build and baseline SonarQube analysis |
| [`scripts/register-nightwatch.ps1`](scripts/register-nightwatch.ps1) | Registers the Windows collection and Discord report tasks |
| [`runs/`](runs) | Log guide and published evidence |
| [`SETUP.md`](SETUP.md) | Windows setup, live connection checks, and optional draft publication |

## Quick start without credentials

From the repository root in PowerShell, with Node.js 22.18+ and npm:

```powershell
Set-Location .\agent
npm.cmd ci --ignore-scripts
npm.cmd run build
npm.cmd run nightshift:dry-run
npm.cmd run demo:security
```

Both commands use the Omega SDK with synthetic findings and scripted replies. `demo:security` exercises 32 simulated findings. Neither command needs the API, a live model, or Discord. Run `npm.cmd test` for the full suite. Candidate checks require the .NET 9 SDK. Use the [agent reference](agent/README.md) for provider modes and command details.

## Run the scheduled workflow on Windows

Install the agent dependencies using the quick start above. Configure `DISCORD_WEBHOOK_URL` in `agent/.env` and sign into GitHub CLI as an account that can publish the evidence file. For live triage, install Tirion and set up its `chatgpt` user profile. Public Cloud reads work without a scanner token. See the [setup guide](SETUP.md) for credentials and troubleshooting.

From the repository root, register the tasks with a future date for the one-time afternoon smoke test:

```powershell
.\scripts\register-nightwatch.ps1 -TestDate (Get-Date).Date.AddDays(1)
```

Windows starts the daily read-only collection at midnight IST and repeats it every 30 minutes through 6:30 a.m. At 7:00 a.m., NightWatch sends the latest successful result to Discord, or a failure notice if all checks failed. Keep Windows signed in and awake with network access. Scheduled events are written to `runs/logs/night-YYYY-MM-DD.jsonl` with UTC timestamps.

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

For `--fix`, wait for the local SonarQube analysis to match your checked-out revision. For `--draft`, that revision must also match remote `main`. Start with the local candidate command to inspect changes before publishing. A draft includes `runs/pr-evidence/fix-<run-id>.jsonl` and a readable timeline in its description. The local log retains later events, including delivery confirmation.

## About the demo API

LegacyOps is a database-free ASP.NET Core 9 backend. See the [seeded training inventory](src/LegacyOps.Api/vulnerabilities.json) for examples. The inventory records the scenarios included in the sample, while the report counts findings from an actual SonarQube analysis.

The API does **not** need to be running for NightWatch. For an isolated local demonstration only, use a separate PowerShell terminal at the repository root:

```powershell
dotnet restore .\src\LegacyOps.Api\LegacyOps.Api.csproj
dotnet run --project .\src\LegacyOps.Api\LegacyOps.Api.csproj --launch-profile http
```

The Development profile binds to `http://127.0.0.1:5080`. Visit `/` for the summary, `/health` for status or `/vulnerabilities` for the inventory. Stop with `Ctrl+C`. Keep the startup guard enabled. Do not exercise the [demo requests](src/LegacyOps.Api/LegacyOps.Api.http) on a machine with sensitive files or credentials, or point fetch endpoints at real internal services.
