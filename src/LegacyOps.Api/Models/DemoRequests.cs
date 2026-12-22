namespace LegacyOps.Api.Models;

public sealed record XmlDocumentRequest(string Xml);

public sealed record LogMessageRequest(string Message);

public sealed record ArchiveRequest(string ArchiveName, string OutputDirectory);

