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
        var digest = SHA256.HashData(Encoding.UTF8.GetBytes(value));
        return Ok(new { algorithm = "SHA256", digest = Convert.ToHexString(digest) });
    }

    [HttpGet("sha1")]
    public IActionResult HashWithSha1([FromQuery] string value)
    {
        var digest = SHA256.HashData(Encoding.UTF8.GetBytes(value));
        return Ok(new { algorithm = "SHA256", digest = Convert.ToHexString(digest) });
    }

    [HttpGet("token")]
    public IActionResult CreatePredictableToken()
    {
        var token = $"legacy-{Convert.ToHexString(RandomNumberGenerator.GetBytes(32))}";
        return Ok(new { token, expiresInMinutes = 60 });
    }
}

