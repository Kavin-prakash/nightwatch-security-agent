# NightWatch agent foundation

Local Windows host only. Never publicly deploy the intentionally vulnerable API. The manual scan reads local SonarQube results. It does not start the API, launch an analysis, or run agents. The separate manual nightshift command runs a read-only Omega team. GitHub-hosted runners cannot reach the host's loopback SonarQube.

## Build and test

From `agent/` in PowerShell with Node.js 22.18+ and npm:

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run build
npm.cmd test
```

The ESM build emits `dist/`. Node's test runner loads the erasable TypeScript source directly. Tests use synthetic configuration and temporary files; no credentials or running services are needed.

## Security Vulnerability Demo (32 simulated findings)

From `agent/`, run `npm.cmd run demo:security`. This standalone offline scenario sends 32 fictional records through Omega with scripted responses, then prints a priority-sorted queue and aggregate counts. Expect 8 P1, 16 P2 and 8 P3 tasks. `DEMO-` IDs and `simulation/` paths are fictional, not SonarQube results. The command does not load `.env`, call services, modify the API, publish a PR or post to Discord. The smaller `nightshift:dry-run` example is unchanged.

## Manual read-only scan

From `agent/`, set these four variables in `.env` or in the process environment (process values take precedence):

- `SONAR_HOST_URL` — loopback only, normally `http://127.0.0.1:9000`.
- `SONAR_MAIN_PROJECT_KEY` — exact key of the project analyzed by CI.
- `SONAR_TOKEN` — a user token for an account with **Browse** on that project. Do not reuse a CI analysis-only token or grant admin access.
- `NIGHTSHIFT_MAX_SONAR_RETRIES` — 0 to 5 additional attempts per request. Each attempt times out after 10 seconds.

Run `npm.cmd run scan`. This runs the TypeScript entry point directly. No GitHub, candidate project, Discord or scheduling settings are required. No .NET process is needed. The command uses GET only and does not follow redirects.

The summary separates unresolved issues, issues of type `VULNERABILITY`, and security hotspots. The gate and metrics describe the existing analysis; a successful read does not mean the gate passed or that the revision matches today's main branch. No raw responses are saved. An HTTP 403 means the operation was denied: check the key, token type and Browse permission. Missing history, invalid responses, changed analysis, or incomplete pagination (including more than 10,000 entries per list) fail the command rather than reporting zero findings.

## Manual read-only Omega team

1. Run `npm.cmd run nightshift:dry-run` for a fully offline demonstration. It uses synthetic findings and scripted replies through the actual Omega SDK, not live AI or SonarQube.
2. For live triage, verify `npm.cmd run scan` first. Configure `OMEGA_MODEL` in `.env` with an Omega-supported `vendor:model` and provide that provider's credentials locally using its required environment variables. The SDK documents `openai:gpt-4o-mini` as a model ID example, not a default. Never commit credentials.
3. Run `npm.cmd run nightshift` only when authorized to send the metadata below to the configured model. Provider charges may apply. No model is selected automatically.

A TypeScript coordinator runs three tool-free Omega roles: Analyst classifies findings, Triage assigns P1–P3 review priorities, and Reporter selects a review focus. Each role gets one turn with a shared two-minute abort signal. Input is limited to run-local numeric references, severity, standard Sonar rule codes (other rules become `other`), and validated prior labels. No file names, finding messages, source code or original issue IDs are included in prompts. Refs are 1-based positions in this run's vulnerability list, not durable identifiers. Output is advisory, not verification.

The coordinator rejects missing or duplicate references, unsupported labels and inconsistent summaries. Zero vulnerabilities skips inference; more than 100 stops without truncation. Counts and quality gate come from SonarQube, not the model. The live command prints a local report and a Discord **preview only**. It never publishes, changes code, or schedules jobs.

## Tirion with ChatGPT sign-in (optional)

Install Tirion on PATH and confirm that your **User** provider profile named `chatgpt` uses **OpenAI → ChatGPT sign-in** (`openai_codex`), not API-key authentication. This requires a plan with Codex access. If needed, select that profile in Tirion Config and sign in from your terminal using `tirion auth login chatgpt --device`. Do not copy sign-in tokens into `.env`.

From `agent/`, run `npm.cmd run nightshift -- --tirion`. Keep the Sonar settings. Neither `OMEGA_MODEL` nor `OPENAI_API_KEY` is required by this mode. Omega runs the same three roles with Tirion as the text provider. Each role starts an ephemeral, tool-disabled headless CLI prompt in a temporary directory, not your repository. This uses the User profile, not workspace-only credentials. The CLI receives restricted metadata and validated labels via stdin, not the agent's service keys. The configured subscription's limits apply. There is no fallback to direct API mode or automatic Discord posting.

## Direct OpenAI mode (optional)

Set `OPENAI_MODEL` to a bare model ID available to your API project (for example `gpt-4o-mini` if available) and set `OPENAI_API_KEY` locally. Keep your existing Sonar settings. Run `npm.cmd run nightshift -- --openai` from `agent/`. This ignores `OMEGA_MODEL` and calls the OpenAI Responses API directly, without streaming, retries or fallback. It requests `store: false`. The same input restrictions, validation, and Discord preview apply. A nonempty report normally uses three paid requests. HTTP 404 means you should check the exact ID and project access; switching transports cannot grant model access. Without `--openai`, the normal Omega workflow is unchanged.

## Optional delivery and candidate fixes

All examples run from `agent/`. Without extra flags, the workflow above remains read-only and previews Discord. `--dry-run` cannot be combined with other flags. Live triage uses your selected model allowance.

- `npm.cmd run nightshift -- --tirion --notify` posts one real aggregate to Discord after success. No edits or GitHub changes.
- `npm.cmd run nightshift -- --tirion --fix` creates a detached worktree under the OS temp directory from the exact analyzed HEAD, stages candidate edits there, and writes `draft.md` beside the worktree. No commit or push. Review with `git -C "<printed worktree path>" diff --cached`. Retain the directory until review is finished. Each invocation creates a fresh candidate; it does not reuse previous edits.
- **Publishing:** `npm.cmd run nightshift -- --tirion --fix --draft --notify` also creates a commit on `nightwatch/fixes-<revision prefix>`, pushes to the project's HTTPS origin, opens a draft against `main` and sends a Discord summary with the confirmed PR link. Omit `--notify` for preview only. Requires Git identity, Git push credentials and an installed, authenticated GitHub CLI (`gh auth status`). It uses CLI authentication, not the agent's `.env` GitHub token. It never merges. If push succeeds but draft creation or delivery fails, inspect the branch/PR before retrying. Existing branches block duplicate publication.

Use only trusted commits: building a .NET project executes project build logic. Run `git rev-parse HEAD` and `npm.cmd run scan` first. If revisions differ, synchronize the checkout and CI analysis before attempting fixes; do not substitute a different revision. A missing or mismatched revision blocks fixes before inference. A draft additionally checks remote main. A failed fix/build stops the workflow before posting a completion message.

Repairs are literal, reviewed replacements at the seven original Sonar file/rule/line locations, not arbitrary AI-generated code. Unknown locations are skipped. The two legacy digest routes now return SHA-256 in candidates, token length changes, TLS uses default certificate validation, XML disallows DTDs, regex matching has a timeout and CORS defaults to same-origin. Review compatibility. The candidate builds and runs targeted controller checks via `checks/Program.cs`; this is **not** a full regression suite or a candidate SonarQube rescan. A draft is for review, not evidence of confirmed resolutions. `npm.cmd test` exercises these changes on a temporary copy with .NET 9 and mocks publication and notification.

## Discord report dashboard

Run `npm.cmd run nightshift -- --tirion` for a terminal preview. Add `--notify` to send one native Discord embed after a successful run. The separate `notify:test` command remains a simple connectivity check.

The dashboard shows the analyzed revision, quality gate, all open issues, vulnerability severity, hotspot review counts, AI priorities and recommended action. Red means urgent findings, a blocker/critical severity or a failed gate. Amber means remaining review work or a warning/unconfigured gate. Green applies only to a passing gate without open vulnerabilities or pending hotspots. A passing gate alone never hides urgent findings.

Candidate reports keep baseline counts visible and distinguish local checks from a pending SonarQube rescan. Only confirmed draft numbers become PR links. No raw finding text, filenames, prompts or credentials are included. Mentions remain disabled.

## Manual Discord test

Set only `DISCORD_WEBHOOK_URL` in `agent/.env` or the process environment. Use the standard HTTPS discord.com webhook URL without query parameters or fragments. Keep it secret.

From `agent/`, `npm.cmd run notify:test` sends **one visible test message** to that webhook, with mentions disabled. It does not run a scan, send findings or start agents. Success requires a Discord message receipt. If delivery is uncertain, check the channel before running it again; the client does not automatically retry. `npm.cmd test` uses mocks and never posts to Discord.

The notification client also supports fixed run lifecycle messages and summary counts. No events are wired to automatic delivery yet.

## Validate all foundation settings

Copy `.env.example` to `.env` locally and fill in the blank values, or set all ten variables in the process environment. Never commit `.env`. For a validation-only check, use dummy tokens and a syntactically valid dummy webhook. After building, run `node --env-file=.env dist/index.js` or `npm.cmd start` for process variables. Success means syntax validation only, not authentication or connectivity.

- `SONAR_HOST_URL`: local HTTP(S) base URL without credentials, query or fragment. `SONAR_MAIN_PROJECT_KEY` and `SONAR_CANDIDATE_PROJECT_KEY` must differ. Example keys are placeholders.
- `GITHUB_REPOSITORY`: `owner/repo`.
- Treat `SONAR_TOKEN`, `GITHUB_TOKEN` and the entire `DISCORD_WEBHOOK_URL` as secrets. The webhook format is HTTPS on discord.com with path `/api/webhooks/<numeric-id>/<token>`. Do not print the config object.
- `NIGHTSHIFT_MAX_HOURS` and `NIGHTSHIFT_MAX_FIX_ATTEMPTS` are positive integers. `NIGHTSHIFT_MAX_SONAR_RETRIES` is a nonnegative integer; zero disables retries. Example values are not implicit defaults.

## Local state

`src/contracts.ts` exports Zod schemas and inferred types. Use `saveCheckpoint` and `loadCheckpoint` with a local path such as `.nightshift/checkpoint.json`, and `appendEvent` with `.nightshift/events.jsonl`. Use one writer per checkpoint and a generated UUID per run. Never use credentials as identifiers or paths.

A save validates version 1 state, writes and syncs an exclusive sibling temp file, closes it, then renames it over the live file. Failed saves leave the previous checkpoint in place. A missing checkpoint returns `null`; malformed or incompatible state throws. Investigate errors rather than silently restarting. Interrupted temp files are ignored. Recovery tracks a zero-based cursor; a future runner must reconstruct the same ordered task list before resuming.

Only structured run metadata enters state files. Findings, reports, arbitrary messages and tool output are not persisted. The read-only team does not persist conversations, resume runs or perform remediation.
