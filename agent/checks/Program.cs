using System;
using System.Linq;
using System.Text.Json;
using LegacyOps.Api.Controllers;
using LegacyOps.Api.Models;
using Microsoft.AspNetCore.Mvc;

static void Check(bool valid)
{
    if (!valid) throw new InvalidOperationException("Candidate regression check failed");
}

var operations = new OperationsController(null, null);
var crypto = new CryptoController();
if (args.Contains("S2755"))
{
    Check(operations.ParseXml(new XmlDocumentRequest("<note>ok</note>")) is OkObjectResult);
    Check(operations.ParseXml(new XmlDocumentRequest("<!DOCTYPE note><note/>")) is BadRequestObjectResult);
}
if (args.Contains("S6444"))
{
    Check(operations.MatchRegex("^abc$", "abc") is OkObjectResult);
    Check(operations.MatchRegex("[", "abc") is BadRequestObjectResult);
}
if (args.Contains("S2245"))
{
    string Token() => JsonSerializer.SerializeToElement(((OkObjectResult)crypto.CreatePredictableToken()).Value).GetProperty("token").GetString();
    var token = Token();
    Check(token.StartsWith("legacy-") && token.Length == 71 && token != Token());
}
if (args.Contains("S4790"))
{
    var changed = 0;
    foreach (var result in new[] { crypto.HashWithMd5("abc"), crypto.HashWithSha1("abc") })
    {
        var json = JsonSerializer.SerializeToElement(((OkObjectResult)result).Value);
        if (json.GetProperty("algorithm").GetString() != "SHA256") continue;
        Check(json.GetProperty("digest").GetString() == "BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD");
        changed++;
    }
    Check(changed > 0);
}
