using System.Collections.Concurrent;
using LegacyOps.Api.Models;
using Microsoft.AspNetCore.Mvc;

namespace LegacyOps.Api.Controllers;

/// <summary>
/// Intentionally vulnerable, opt-in endpoints for the Night Shift security test.
/// The data is synthetic and exists only in this process.
/// </summary>
[ApiController]
[Route("api/tonight-lab")]
public sealed class TonightLabController : ControllerBase
{
    private static readonly ConcurrentDictionary<int, DemoAccount> Accounts = new(
        new[]
        {
            new KeyValuePair<int, DemoAccount>(
                1001,
                new DemoAccount(1001, "Ada Demo", "ada@example.invalid", "viewer", 500m)),
            new KeyValuePair<int, DemoAccount>(
                1002,
                new DemoAccount(1002, "Linus Demo", "linus@example.invalid", "operator", 1_000m))
        });

    private readonly IWebHostEnvironment _environment;
    private readonly IConfiguration _configuration;

    public TonightLabController(
        IWebHostEnvironment environment,
        IConfiguration configuration)
    {
        _environment = environment;
        _configuration = configuration;
    }

    [HttpGet("welcome")]
    public IActionResult Welcome([FromQuery] string displayName)
    {
        if (!LabIsEnabled())
        {
            return NotFound();
        }

        // VULN-XSS-001: attacker-controlled HTML is reflected without encoding.
        var page = $"""
            <!doctype html>
            <html lang="en">
              <body>
                <h1>Welcome, {displayName}</h1>
                <p>Night Shift local security lab</p>
              </body>
            </html>
            """;
        return Content(page, "text/html");
    }

    [HttpGet("accounts/{accountId:int}")]
    public IActionResult GetAccount(int accountId)
    {
        if (!LabIsEnabled())
        {
            return NotFound();
        }

        // VULN-IDOR-001: no identity or ownership check protects sequential account IDs.
        return Accounts.TryGetValue(accountId, out var account)
            ? Ok(account)
            : NotFound();
    }

    [HttpPut("accounts/{accountId:int}")]
    public IActionResult UpdateAccount(int accountId, [FromBody] DemoAccountUpdate request)
    {
        if (!LabIsEnabled())
        {
            return NotFound();
        }

        if (!Accounts.TryGetValue(accountId, out var account))
        {
            return NotFound();
        }

        // VULN-MASS-001: every bound field is trusted, including role and credit limit.
        var updated = account with
        {
            DisplayName = request.DisplayName,
            Role = request.Role,
            CreditLimit = request.CreditLimit
        };
        Accounts[accountId] = updated;
        return Ok(updated);
    }

    private bool LabIsEnabled() =>
        _environment.IsDevelopment() &&
        string.Equals(
            _configuration["ENABLE_VULNERABILITY_LAB"],
            "true",
            StringComparison.OrdinalIgnoreCase);
}
