namespace LegacyOps.Api.Models;

public sealed record XmlDocumentRequest(string Xml);

public sealed record LogMessageRequest(string Message);

public sealed record ArchiveRequest(string ArchiveName, string OutputDirectory);

public sealed record DemoAccount(
    int Id,
    string DisplayName,
    string Email,
    string Role,
    decimal CreditLimit);

public sealed record DemoAccountUpdate(
    string DisplayName,
    string Role,
    decimal CreditLimit);

