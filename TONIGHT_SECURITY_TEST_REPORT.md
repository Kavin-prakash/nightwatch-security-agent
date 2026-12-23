# Tonight vulnerability-lab report

- Date: 2026-12-23
- Scope: `src/LegacyOps.Api`
- Status: intentionally vulnerable, local training use only

## Safety boundary

The three routes in this change use synthetic in-memory records. They return `404` unless both conditions are true:

1. `ASPNETCORE_ENVIRONMENT=Development`
2. `ENABLE_VULNERABILITY_LAB=true`

The API remains bound to `127.0.0.1:5080`. Do not deploy it, expose the port, provide real credentials, or connect it to production data.

## Added scenarios

| ID | CWE | Endpoint | Expected security result |
| --- | --- | --- | --- |
| VULN-XSS-001 | CWE-79 | `GET /api/tonight-lab/welcome` | Caller input is returned in an HTML response without encoding. |
| VULN-IDOR-001 | CWE-639 | `GET /api/tonight-lab/accounts/{accountId}` | Sequential fake account records are returned without an identity or ownership check. |
| VULN-MASS-001 | CWE-915 | `PUT /api/tonight-lab/accounts/{accountId}` | The request can overwrite privileged `role` and `creditLimit` fields. |

## Verification completed

The following checks passed on 2026-12-23:

- `.NET 9 Release` build: **0 warnings, 0 errors**;
- JSON inventory parse and all three new vulnerability IDs present;
- lab disabled: guarded route returned **HTTP 404**;
- lab enabled: reflected HTML marker returned unencoded;
- lab enabled: changing the sequential ID returned fake account `1002`;
- lab enabled: fake account `1001` accepted `role=administrator` and `creditLimit=999999`;
- after verification, the loopback API was restored with the lab flag disabled.

## Local reproduction

From the repository root, start the isolated target:

```powershell
$env:ENABLE_VULNERABILITY_LAB = 'true'
dotnet run --project .\src\LegacyOps.Api\LegacyOps.Api.csproj --launch-profile http
```

Use `src/LegacyOps.Api/LegacyOps.Api.http` for harmless requests. Remove the environment variable and restart the API when testing is complete.

## Competition handoff

Expected scanner categories are input handling, missing object authorization, and unsafe model binding. These findings are deliberate seeds, not remediation candidates. Revert this change or keep the opt-in guard disabled after the competition test.
