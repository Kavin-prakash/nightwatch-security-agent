using System.Text.Json;

var builder = WebApplication.CreateBuilder(args);

// Keep the deliberately vulnerable target local unless a developer explicitly overrides it.
builder.WebHost.UseUrls("http://127.0.0.1:5080");

builder.Services.AddControllers();

// VULN-CORS-001: every origin, method, and header is trusted.
builder.Services.AddCors(options =>
{
    options.AddPolicy("DemoWideOpen", policy =>
        policy.AllowAnyOrigin()
            .AllowAnyMethod()
            .AllowAnyHeader());
});

var app = builder.Build();

if (!app.Environment.IsDevelopment() &&
    !string.Equals(
        Environment.GetEnvironmentVariable("ALLOW_INSECURE_DEMO"),
        "true",
        StringComparison.OrdinalIgnoreCase))
{
    throw new InvalidOperationException(
        "LegacyOps.Api is intentionally vulnerable and is blocked outside Development. " +
        "Never enable it in a production environment.");
}

// VULN-ERR-001: detailed exceptions are exposed to callers.
app.UseDeveloperExceptionPage();
app.UseCors("DemoWideOpen");

app.MapGet("/", () => Results.Json(new
{
    application = "LegacyOps API",
    purpose = "Intentionally vulnerable Night Shift remediation target",
    warning = "LOCAL DEMO ONLY - NEVER DEPLOY",
    documentation = "/vulnerabilities",
    inventory = "/vulnerabilities"
}));

app.MapGet("/health", () => Results.Ok(new
{
    status = "running",
    safety = "intentionally-vulnerable",
    utc = DateTimeOffset.UtcNow
}));

app.MapGet("/vulnerabilities", async (IWebHostEnvironment environment) =>
{
    var inventoryPath = Path.Combine(environment.ContentRootPath, "vulnerabilities.json");
    await using var stream = File.OpenRead(inventoryPath);
    var inventory = await JsonSerializer.DeserializeAsync<JsonElement>(stream);
    return Results.Json(inventory);
});

app.MapControllers();
app.Run();

public partial class Program;

