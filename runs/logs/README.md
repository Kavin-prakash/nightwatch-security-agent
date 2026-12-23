# NightWatch run evidence

Windows Task Scheduler writes one JSON Lines file per date and mode. Each entry uses a UTC timestamp and identifies the shift. It records baseline reads, completed agent roles, completed or failed collection slots, and Discord delivery confirmation. Completed results contain only aggregate counts and the validated review recommendation.

The afternoon test collects at 2:30, 2:40, and 2:50 p.m. IST and posts at 3 p.m. The overnight schedule starts at midnight IST, collects every 30 minutes through 6:30 a.m., and posts the latest completed dashboard at 7 a.m. A failed slot remains visible. If no slot succeeds, the handover reports failure. The workflow does not edit source code, publish PRs, or start a new Sonar analysis.

Check the log before submitting it. The test file proves the short scheduled path only. An overnight log must show actual successful agent work across the required period. Windows restarts can pick up at a later scheduled slot, but this does not demonstrate resuming an interrupted agent step. Record that separately after implementing step-level recovery.

Register the tasks from Windows PowerShell under the same signed-in account used for Tirion and Docker Desktop:

```powershell
.\scripts\register-nightwatch.ps1 -TestDate '2026-12-23'
```

Use a future test date if the requested window has passed. Keep Windows signed in and awake and the network available. The screen can be locked. The tasks request wake timers and do not change workstation power settings.

The scheduled jobs read [SonarQube Cloud on main](https://sonarcloud.io/summary/overall?id=Kavin-prakash_nightwatch-security-agent&branch=main) anonymously. Local scan commands keep their existing SonarQube settings. When the Cloud scan has no vulnerabilities, the log records that triage was skipped. Such a run proves collection and reporting only, with no completed agent handoffs.

If the latest scheduled result has zero vulnerabilities, the report task uses the Windows account's saved GitHub CLI login to create one sanitized Markdown snapshot under `runs/evidence/` on GitHub `main`. The Discord report links to the confirmed file. A GitHub permission or branch protection failure is logged locally, and the Discord report proceeds without a GitHub link. The raw JSONL and Discord delivery receipt remain local.

## Fix runs and pull requests

Every live `--fix` run writes a separate `fix-<UTC-date>-<run-id>.jsonl` file here. It records the baseline revision and gate, validated role handoffs, priority counts, candidate verification, and the outcome of any requested GitHub or Discord delivery.

With `--draft`, NightWatch commits one sanitized copy up through candidate verification under `runs/pr-evidence/fix-<run-id>.jsonl` on the fix branch. Follow the PR link in Discord, then open **Files changed** or select **Open the committed run log** in the PR description. The description also shows the UTC timeline and records when a SonarQube rescan is still required. Publication and Discord delivery happen later, so their receipts are retained in the local log using the same run ID.

Keep the JSONL files for local review or an approved private archive. The log folder ignores JSONL files in Git. Review and export only the relevant sanitized entries if sharing further evidence. Neither the PR evidence nor the fix log includes tokens, webhook URLs, model prompts, source snippets, or raw command output. Keep scheduled Cloud scans and manual fix runs separate when reporting results.
