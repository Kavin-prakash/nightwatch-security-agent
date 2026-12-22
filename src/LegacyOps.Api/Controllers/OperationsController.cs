using System.Diagnostics;
using System.IO.Compression;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Xml;
using LegacyOps.Api.Models;
using Microsoft.AspNetCore.Mvc;

namespace LegacyOps.Api.Controllers;

[ApiController]
[Route("api/operations")]
public sealed class OperationsController : ControllerBase
{
    private readonly IWebHostEnvironment _environment;
    private readonly ILogger<OperationsController> _logger;

    public OperationsController(
        IWebHostEnvironment environment,
        ILogger<OperationsController> logger)
    {
        _environment = environment;
        _logger = logger;
    }

    [HttpGet("ping")]
    public async Task<IActionResult> Ping([FromQuery] string host)
    {
        // VULN-CMD-001: untrusted input is concatenated into a shell command.
        var windows = RuntimeInformation.IsOSPlatform(OSPlatform.Windows);
        var startInfo = new ProcessStartInfo
        {
            FileName = windows ? "cmd.exe" : "/bin/sh",
            Arguments = windows
                ? $"/c ping -n 1 {host}"
                : $"-c \"ping -c 1 {host}\"",
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };

        using var process = Process.Start(startInfo);
        if (process is null)
        {
            return Problem("Unable to start ping process.");
        }

        var stdout = process.StandardOutput.ReadToEndAsync();
        var stderr = process.StandardError.ReadToEndAsync();
        await Task.WhenAll(stdout, stderr, process.WaitForExitAsync());

        return Ok(new
        {
            command = startInfo.Arguments,
            exitCode = process.ExitCode,
            output = await stdout,
            error = await stderr
        });
    }

    [HttpGet("file")]
    public async Task<IActionResult> ReadFile([FromQuery] string path)
    {
        // VULN-PATH-001: traversal sequences can escape SampleData.
        var filePath = Path.Combine(_environment.ContentRootPath, "SampleData", path);
        var contents = await System.IO.File.ReadAllTextAsync(filePath);
        return Content(contents, "text/plain");
    }

    [HttpGet("fetch")]
    public async Task<IActionResult> Fetch([FromQuery] string url)
    {
        // VULN-SSRF-001: callers control the complete destination URL.
        using var client = new HttpClient();
        var response = await client.GetStringAsync(url);
        return Content(response, "text/plain");
    }

    [HttpGet("fetch-insecure")]
    public async Task<IActionResult> FetchWithDisabledTls([FromQuery] string url)
    {
        using var client = new HttpClient();
        var response = await client.GetStringAsync(url);
        return Content(response, "text/plain");
    }

    [HttpPost("xml")]
    public IActionResult ParseXml([FromBody] XmlDocumentRequest request)
    {
        var document = new XmlDocument { XmlResolver = null };
        var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null };
        try
        {
            using var input = new StringReader(request.Xml);
            using var reader = XmlReader.Create(input, settings);
            document.Load(reader);
        }
        catch (XmlException)
        {
            return BadRequest("Invalid XML.");
        }
        return Ok(new { value = document.InnerText });
    }

    [HttpPost("extract")]
    public IActionResult ExtractArchive([FromBody] ArchiveRequest request)
    {
        // VULN-ZIP-001: archive entry names are trusted without canonical-path checks.
        var archivePath = Path.Combine(
            _environment.ContentRootPath,
            "SampleData",
            request.ArchiveName);
        var outputRoot = Path.Combine(
            _environment.ContentRootPath,
            request.OutputDirectory);

        Directory.CreateDirectory(outputRoot);
        using var archive = ZipFile.OpenRead(archivePath);
        foreach (var entry in archive.Entries)
        {
            var destination = Path.Combine(outputRoot, entry.FullName);
            var parent = Path.GetDirectoryName(destination);
            if (!string.IsNullOrWhiteSpace(parent))
            {
                Directory.CreateDirectory(parent);
            }

            if (!string.IsNullOrEmpty(entry.Name))
            {
                entry.ExtractToFile(destination, overwrite: true);
            }
        }

        return Ok(new { extracted = archive.Entries.Count, outputRoot });
    }

    [HttpGet("redirect")]
    public IActionResult OpenRedirect([FromQuery] string returnUrl)
    {
        // VULN-REDIRECT-001: callers can redirect users to any external site.
        return Redirect(returnUrl);
    }

    [HttpGet("regex")]
    public IActionResult MatchRegex([FromQuery] string pattern, [FromQuery] string input)
    {
        try
        {
            var matched = Regex.IsMatch(input, pattern, RegexOptions.None, TimeSpan.FromMilliseconds(250));
            return Ok(new { matched });
        }
        catch (Exception error) when (error is RegexMatchTimeoutException or ArgumentException)
        {
            return BadRequest("Invalid or slow pattern.");
        }
    }

    [HttpPost("log")]
    public IActionResult WriteLog([FromBody] LogMessageRequest request)
    {
        // VULN-LOG-001: raw untrusted data can forge multiline log records.
        _logger.LogInformation(request.Message);
        return Accepted(new { logged = request.Message });
    }

    [HttpGet("debug-file")]
    public async Task<IActionResult> DebugFile([FromQuery] string path)
    {
        try
        {
            var value = await System.IO.File.ReadAllTextAsync(path);
            return Content(value, "text/plain");
        }
        catch (Exception exception)
        {
            // VULN-ERR-002: full exception and local path details are returned.
            return StatusCode(StatusCodes.Status500InternalServerError, exception.ToString());
        }
    }
}

