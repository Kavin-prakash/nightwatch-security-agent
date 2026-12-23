# NightWatch setup — Windows PowerShell

[Overview](README.md) · [What NightWatch automates](README.md#what-nightwatch-automates) · [Agent reference](agent/README.md)

Start at the repository root. The offline demo is the fastest way to evaluate the Omega team. To reproduce the live demo, run the build on the Windows runner, confirm the local SonarQube analysis, and start NightWatch from `agent/`. Publishing a draft and sending Discord notifications are separate opt-in steps..

## 1. Check prerequisites

| Dependency | Needed for |
| --- | --- |
| Node.js 22.18+ and npm | TypeScript agent, tests and scripts |
| Git | Revision checks, isolated candidates and publication |
| .NET SDK 9.0.306 or compatible patch per [global.json](global.json) | Full test suite, candidate checks and optional demo API |
| Docker Desktop and local SonarQube | Live findings, not the offline demo |
| Tirion CLI and eligible ChatGPT sign-in | Recommended `--tirion` route; alternatives below |
| Discord webhook | Only `--notify` and `notify:test` |
| GitHub CLI, Git identity and push access | Only `--draft` |

```powershell
node --version
npm.cmd --version
git --version
dotnet --version
```

Use `npm.cmd` if PowerShell blocks `npm.ps1`. Do not weaken the execution policy. The intentionally vulnerable API should stay stopped for this workflow. See [security boundaries](SECURITY.md).

## 2. Install and verify locally

```powershell
Set-Location .\agent
npm.cmd ci --ignore-scripts
npm.cmd run build
npm.cmd test
npm.cmd run nightshift:dry-run
```

**Stay in `agent/` for the rest of this guide.** Tests use synthetic inputs, mocked external services and a temporary .NET copy. The demo should print `OFFLINE DEMO`, two sample tasks and a recommendation. It does not prove live sign-in.

## 3. Connect to the existing SonarQube baseline

Start Docker Desktop and your local SonarQube container. Check the service:

```powershell
docker ps
Invoke-RestMethod 'http://127.0.0.1:9000/api/system/status' | Select-Object status, version
```

Wait for `UP`. For a new environment, provision a local SonarQube project and complete a trusted analysis before proceeding. Keep the server on loopback. Importing a repository or linking a GitHub App alone does not produce findings.

The [build workflow](.github/workflows/build.yml) uses a self-hosted runner with `Windows` and `X64` labels on pushes to `main`. Run it on the same host as SonarQube when the server is bound to loopback. Configure GitHub Actions secrets `SONAR_HOST_URL` and `SONAR_TOKEN` for the scanner. For a different SonarQube project, update the scanner's `/k:` value and use the same key in `SONAR_MAIN_PROJECT_KEY`. Verify the analyzed revision in SonarQube after CI succeeds. Keep untrusted pull request workflows off the local runner.

Create a **User Token** for an account with **Browse** permission on the project. Keep this separate from the CI analysis token. In SonarQube, use **My Account → Security**. Never paste a token into a chat, command history or tracked file.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Edit these entries in the local file. Replace the example key and fill in the blank token; do not overwrite an existing `.env`.

```dotenv
SONAR_HOST_URL=http://127.0.0.1:9000
SONAR_MAIN_PROJECT_KEY=replace-with-your-project-key
SONAR_TOKEN=
NIGHTSHIFT_MAX_SONAR_RETRIES=2
```

Process environment variables take precedence over `.env`. The manual scan accepts 0–5 retries. Check that Git ignores the file, then read the baseline:

```powershell
git check-ignore .env
npm.cmd run scan
```

Expect an analysis revision, gate, issue counts and metrics. This is a **read**, not a new scan submission. If `.env` is not ignored, do not stage it. The [template](agent/.env.example) contains additional optional settings. `npm.cmd start` is a separate, full configuration check, not the live team command.

## 4. Select one AI route

### Recommended: Tirion with ChatGPT sign-in

```powershell
tirion --version
```

In Tirion Config, confirm a **User** provider profile named `chatgpt` that uses **OpenAI → ChatGPT sign-in** with Codex access. A workspace-only profile is not enough: the CLI runs in a temporary directory. If the profile exists but needs authentication, run this in your terminal and follow the device sign-in instructions:

```powershell
tirion auth login chatgpt --device
```

Run the read-only team:

```powershell
npm.cmd run nightshift -- --tirion
```

Expect JSON followed by `Discord preview only`. Returning to PowerShell is normal. No API key is required by this route; subscription limits apply. Do not copy ChatGPT cookies or sign-in tokens into `.env`.

### Alternative model routes

| Command | Additional settings in `agent/.env` |
| --- | --- |
| `npm.cmd run nightshift` | `OMEGA_MODEL` in `vendor:model` form and the vendor's required credentials |
| `npm.cmd run nightshift -- --openai` | `OPENAI_MODEL` as a bare API model ID and `OPENAI_API_KEY` |

Use only models your account can access. API billing is separate from ChatGPT subscription access. The model receives run-local references, severity, rule codes, and validated labels. Source files, raw finding messages and service credentials stay outside the model prompt. See the [agent reference](agent/README.md).

## 5. Optional: deliver a Discord dashboard

Set `DISCORD_WEBHOOK_URL` to the channel's HTTPS `discord.com` webhook URL without query parameters or fragments. Protect the full URL as a secret. Each command below sends **one visible message** on success; choose the one you need.

```powershell
# Connectivity only, no AI
npm.cmd run notify:test

# Fresh AI report with the dashboard embed
npm.cmd run nightshift -- --tirion --notify
```

Look for `Discord confirmed delivery.` for the report. Check the channel before retrying an uncertain delivery. The client does not automatically retry a POST.

## 6. Optional: prepare a local candidate

Use a trusted checkout. Compare `HEAD` with the completed analysis revision. The CLI summary abbreviates the hash, and `--fix` verifies the full value. If a recent commit changed the revision, wait for the runner to finish the new baseline before retrying.

```powershell
git status --short --branch
git rev-parse HEAD
npm.cmd run scan
npm.cmd run nightshift -- --tirion --fix
```

On success, copy the printed worktree path into `$candidate` below. The changes are staged there, not in the main checkout. `draft.md` sits beside the worktree in its parent directory.

```powershell
$candidate = Read-Host 'Paste the isolated worktree path'
git -C $candidate diff --cached --stat
git -C $candidate diff --cached
git worktree list
```

Review the candidate and retain the worktree as long as needed. The local results cover the build and targeted checks. Run a separate SonarQube analysis to verify findings on the candidate.

## 7. Optional: publish a real draft PR

The publisher targets **Kavin-prakash/nightwatch-security-agent** through its HTTPS `origin`, not an arbitrary repository from `.env`. Install GitHub CLI if necessary, sign in using `gh auth login`, and verify Git credentials separately. The publisher uses saved CLI authentication, not `GITHUB_TOKEN` from the agent file.

```powershell
gh --version
gh auth status --hostname github.com
git remote get-url --push origin
git config user.name
git config user.email
git ls-remote origin refs/heads/main
```

Do not share output containing private remote credentials. Confirm the remote `main` revision matches local `HEAD` and SonarQube. **Only with permission to commit, push, open a draft and post to Discord**, run:

```powershell
npm.cmd run nightshift -- --tirion --fix --draft --notify
```

This builds a fresh candidate from the analyzed revision. Inspect the resulting draft, then use GitHub's review flow to decide whether to merge. `--notify` adds the confirmed draft link to the Discord report. [Draft PR #2](https://github.com/Kavin-prakash/nightwatch-security-agent/pull/2) shows the demonstrated result and its verification limits.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| SonarQube 401 or 403 | Check the project key, user token, Browse permission and overriding process variables. |
| Missing analysis or revision mismatch | Inspect `git status` and `git fetch origin`. Reconcile local `main` with the trusted analyzed commit and wait for CI analysis to finish. Never reset local work or move the baseline tag to bypass this check. |
| Tirion fails | Verify PATH, the `chatgpt` User profile, sign-in and plan limits. Check the offline demo separately. |
| API 404 or 429 | Verify exact model access, API quota, billing and rate limits. Changing the transport does not grant access. |
| No edits | Zero vulnerability tasks skips candidate generation. New or shifted locations may not match the reviewed catalog. |
| Draft creation or Discord fails after a push | Inspect the existing `nightwatch/fixes-…` branch, PR and channel first. A delivery failure does not undo a successful push. |
