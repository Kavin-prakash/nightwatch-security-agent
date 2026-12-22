using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Mvc;

namespace LegacyOps.Api.Controllers;

[ApiController]
[Route("api/crypto")]
public sealed class CryptoController : ControllerBase
{
    [HttpGet("md5")]
    public IActionResult HashWithMd5([FromQuery] string value)
    {
        // VULN-CRYPTO-001: MD5 is unsuitable for security-sensitive hashing.
        var digest = MD5.HashData(Encoding.UTF8.GetBytes(value));
        return Ok(new { algorithm = "MD5", digest = Convert.ToHexString(digest) });
    }

    [HttpGet("sha1")]
    public IActionResult HashWithSha1([FromQuery] string value)
    {
        // VULN-CRYPTO-002: SHA-1 is collision-prone.
        var digest = SHA1.HashData(Encoding.UTF8.GetBytes(value));
        return Ok(new { algorithm = "SHA1", digest = Convert.ToHexString(digest) });
    }

    [HttpGet("token")]
    public IActionResult CreatePredictableToken()
    {
        // VULN-RNG-001: System.Random must not generate authentication tokens.
        var random = new Random();
        var token = $"legacy-{random.Next(100000, 999999)}";
        return Ok(new { token, expiresInMinutes = 60 });
    }
}

