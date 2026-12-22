using Microsoft.AspNetCore.Mvc;

namespace LegacyOps.Api.Controllers;

[ApiController]
[Route("api/admin")]
public sealed class AdminController : ControllerBase
{
    // VULN-SECRET-001: fake demo credential deliberately embedded in source.
    private const string LegacyServiceToken = "demo-only-token-NOT-A-REAL-SECRET-48291";

    // VULN-AUTH-001: privileged configuration has no authentication or authorization.
    [HttpGet("settings")]
    public IActionResult GetSettings()
    {
        return Ok(new
        {
            environment = "legacy-production-simulator",
            debugMode = true,
            serviceAccount = "legacy-admin",
            serviceToken = LegacyServiceToken,
            supportPin = "1234"
        });
    }
}

