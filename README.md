# LegacyOps API — Intentionally Vulnerable Demo

> [!CAUTION]
> This application is deliberately insecure. It exists only as a local security-remediation target for the Night Shift hackathon. Never deploy it, expose it to a network, or use it with real secrets or data.

LegacyOps API is a database-free ASP.NET Core backend containing independent security vulnerabilities for SonarQube Cloud, Tirion, and any Omega agent team to discover and repair overnight.

## Requirements

- .NET SDK 9.0.306 or a compatible .NET 9 patch

## Run locally

```powershell
dotnet restore .\src\LegacyOps.Api\LegacyOps.Api.csproj
dotnet run --project .\src\LegacyOps.Api\LegacyOps.Api.csproj
```

The API listens only on `http://127.0.0.1:5080`.

- API summary: `GET http://127.0.0.1:5080/`
- Health check: `GET http://127.0.0.1:5080/health`
- Vulnerability inventory: `GET http://127.0.0.1:5080/vulnerabilities`
- Request examples: `src/LegacyOps.Api/LegacyOps.Api.http`

## Seeded vulnerability families

The application intentionally contains command injection, path traversal, SSRF, XXE, Zip Slip, weak cryptography, predictable tokens, disabled TLS validation, log injection, permissive CORS, missing authorization, hard-coded credentials, open redirect, ReDoS, and sensitive error disclosure.

See [`vulnerabilities.json`](src/LegacyOps.Api/vulnerabilities.json) for the demonstration inventory. The inventory is not a substitute for scanning: SonarQube findings remain the source of truth for the night-shift workflow.

## Safety boundaries

- The default listener is loopback-only.
- Startup is blocked outside the Development environment unless `ALLOW_INSECURE_DEMO=true` is explicitly set.
- All included credentials and records are fake.
- Dangerous endpoints must not be tested on a machine containing sensitive files or credentials.
- Do not point SSRF or TLS demonstration endpoints at real internal services.

## Intended lifecycle

1. Commit and tag this state as the vulnerable baseline.
2. Import the repository into SonarQube Cloud.
3. Let the Omega agent team triage findings and hand bounded fixes to Tirion.
4. Run tests and SonarQube analysis on the remediation branch.
5. Open a pull request and require human approval before merging.

