# NightWatch AI team and execution flow

[Project overview](README.md) · [Windows setup](SETUP.md) · [Agent reference](agent/README.md)

NightWatch answers three questions: **What did SonarQube find? What needs attention first? Which changes can we safely propose for review?** SonarQube supplies evidence, the models prioritize it, and TypeScript controls every action that can change a file or contact another service.

## From commit to review

```mermaid
flowchart TD
  A[Push to main] --> B[Self-hosted Windows CI]
  B --> C[Build .NET and submit SonarQube analysis]
  C --> D[(Local SonarQube)]
  E[Manual NightWatch command] --> F[Read baseline and check options]
  D --> F
  F --> G{Vulnerabilities?}
  G -->|None| K[Report baseline counts]
  G -->|1 to 100| H[Analyst: classify]
  H --> I[Triage: prioritize]
  I --> J[Reporter: recommend]
  J --> K
  K --> L{Fix requested and tasks present?}
  L -->|No| P{Notify requested?}
  L -->|Yes| M[Isolated worktree and supported edits]
  M --> N[Build, controller checks and Git checks]
  N -->|Pass| O{Draft requested?}
  N -->|Fail| X[Stop for review]
  O -->|No| P
  O -->|Yes| Q[Push candidate and open draft PR]
  Q --> P
  P -->|Yes| R[Discord dashboard]
  P -->|No| S[Terminal preview]
```

The manual command reads an existing analysis. A push does not start the team. A scan is not a deployment, and no running API or database is required.

## Who does what?

| Component | Input | Decision or output |
| --- | --- | --- |
| [Coordinator](agent/src/nightshift.ts) | Flags and validated configuration | Chooses the provider, reads the baseline, checks revisions, sequences the team and gates side effects. This is code, not a fourth model. |
| [SonarQube client](agent/src/integrations/sonar/sonarClient.ts) | Loopback server and project key | Reads unresolved issues, hotspots, analysis revision, gate and measures. Only `VULNERABILITY` issues enter AI triage. |
| Analyst | Run-local reference, severity and allowlisted rule code | One category per reference: `access`, `data`, `configuration`, `input` or `other`. |
| Triage | Validated categories and restricted finding metadata | One priority per reference: P1 urgent, P2 normal or P3 low. |
| Reporter | Highest priority and categories present at that priority | One `focus` and one action: `review-controls`, `review-data-handling`, `review-configuration` or `manual-review`. |
| [Candidate builder](agent/src/remediation/candidate.ts) | Original local findings mapped back from validated references | Applies matching reviewed replacements and verifies the candidate. The model cannot supply commands or patches. |
| [Draft publisher](agent/src/remediation/draft.ts) | Checked Git tree and baseline revision | Optionally creates a branch, commits, pushes and opens a draft. Human review is required. |
| [Discord renderer](agent/src/integrations/discord/reportEmbed.ts) | Validated counts, recommendation and optional candidate information | Produces a local preview or a Discord embed. No raw model text, file paths or credentials. |

## Model boundaries

[Team coordination](agent/src/agents/team.ts) validates each response before handing it to the next role. References are **one-based positions for this run**, not permanent Sonar IDs. Missing, duplicate or invented references stop the run. The Reporter must select a category from the highest-priority group. Invalid output is not interpreted as a clean report.

- `--tirion`: Omega coordinates three roles. The [Tirion adapter](agent/src/agents/tirion.ts) sends restricted text through ephemeral CLI prompts with tools and subagents disabled. The Reporter uses a constrained JSON schema.
- No provider flag: Omega uses the configured `vendor:model` provider. `--openai` instead calls the [OpenAI Responses API](agent/src/agents/openai.ts) directly using the same role contracts.
- `--dry-run`: synthetic data and scripted responses, no live inference. It cannot be combined with other flags.
- Zero vulnerabilities skips inference. More than 100 stops rather than silently dropping findings. The team has a shared two-minute abort signal. This is not an eight-hour autonomous loop.

The coordinator keeps file paths, messages, original issue IDs and source code out of the prompts. The model sees limited metadata, so its labels are review suggestions, not an independent source audit. The configured provider can consume plan allowance or API credits.

## Example: reading a report

In one observed run, revision `4717b3f9dbb7` had **11 unresolved issues**, including **7 vulnerabilities**, with **0 hotspots**. The quality gate was `OK`. This is a historical example, not a fixed expected result.

| View | Breakdown |
| --- | --- |
| Sonar severity | 1 blocker, 3 critical, 2 major, 1 minor |
| AI review queue | 4 P1, 2 P2, 1 P3 |
| Reporter recommendation | Data — review data handling |
| Dashboard | Red: urgent work remains despite the passing gate |

Severity and priority describe the **same seven findings**. Do not add them together. The other four unresolved issues were not vulnerability tasks. Hotspots are counted separately. A preview is not a delivery receipt.

## What `--fix` actually changes

The [repair catalog](agent/src/remediation/fixes.ts) handles seven original locations across six rules. A match requires the exact rule, file and line. The expected source block must occur exactly once. Unknown locations are skipped; no matches stops candidate creation. Priorities order the report, not permission to edit arbitrary code.

| Rule | Candidate change | Review focus |
| --- | --- | --- |
| S4790 (two locations) | Use SHA-256 on the legacy MD5 and SHA-1 routes | Digest lengths and client compatibility |
| S2245 | Generate tokens with a cryptographic RNG | Token length and format |
| S4830 | Restore normal certificate validation | Trust configuration |
| S2755 | Disable external XML resolution and prohibit DTDs | Invalid XML handling |
| S6444 | Bound regex evaluation to 250 ms | Timeout and invalid-pattern responses |
| S5122 | Remove permissive CORS | Browser clients that relied on cross-origin access |

### Verification and publication gates

1. For nonempty fix runs, the full analyzed revision must equal local `HEAD` before inference and candidate creation. A new detached worktree starts from that commit, **not** from unstaged edits.
2. NightWatch stages only the selected paths and records the Git tree. A temporary .NET project builds the candidate and runs [targeted controller checks](agent/checks/Program.cs) for applicable digest, token, XML and regex edits. TLS and CORS still require compatibility review. Git checks reject unexpected tracked differences.
3. Local mode prints the worktree path and writes `draft.md` in its parent. Each invocation creates a fresh candidate. It does not resume a previous worktree.
4. `--draft` requires `--fix`. The publisher checks the configured HTTPS push destination, GitHub CLI authentication, remote `main`, candidate revision and branch uniqueness. It compares the tree before and after commit, pushes `nightwatch/fixes-<12-character revision>` and requests a **draft** against `main`. It never merges.
5. `--notify` sends one dashboard after success. A confirmed draft adds a PR link. A failed earlier stage prevents the completion post. A Discord failure after a push does not undo GitHub changes.

## What remains manual

The original vulnerability inventory is not an acceptance test. Candidate SonarQube rescanning, automatic resolution comparisons, scheduled execution and run-level checkpoint recovery are not wired into this flow. Checkpoint and event-log utilities exist, but the team does not persist conversations or use Omega Memory for prior decisions. Review the diff and independently verify candidate findings before approving a merge.
