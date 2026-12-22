import type { SecurityFinding } from '../contracts.ts';

export class CandidateError extends Error {}
export const api = 'src/LegacyOps.Api';
const crypto = `${api}/Controllers/CryptoController.cs`;
const operations = `${api}/Controllers/OperationsController.cs`;
const program = `${api}/Program.cs`;

// Only reviewed literal edits can enter a candidate. Finding text never becomes code.
export const fixes = [
  ...['MD5', 'SHA1'].map((algorithm, index) => ({
    file: crypto, rule: 'S4790', line: index ? 23 : 15,
    before: `// ${index ? 'VULN-CRYPTO-002: SHA-1 is collision-prone.' : 'VULN-CRYPTO-001: MD5 is unsuitable for security-sensitive hashing.'}
        var digest = ${algorithm}.HashData(Encoding.UTF8.GetBytes(value));
        return Ok(new { algorithm = "${algorithm}", digest = Convert.ToHexString(digest) });`,
    after: `var digest = SHA256.HashData(Encoding.UTF8.GetBytes(value));
        return Ok(new { algorithm = "SHA256", digest = Convert.ToHexString(digest) });`,
  })),
  {
    file: crypto, rule: 'S2245', line: 31,
    before: `// VULN-RNG-001: System.Random must not generate authentication tokens.
        var random = new Random();
        var token = $"legacy-{random.Next(100000, 999999)}";`,
    after: 'var token = $"legacy-{Convert.ToHexString(RandomNumberGenerator.GetBytes(32))}";',
  },
  {
    file: operations, rule: 'S4830', line: 87,
    before: `// VULN-TLS-001: every server certificate is accepted.
        using var handler = new HttpClientHandler
        {
            ServerCertificateCustomValidationCallback = (_, _, _, _) => true
        };
        using var client = new HttpClient(handler);`,
    after: 'using var client = new HttpClient();',
  },
  {
    file: operations, rule: 'S2755', line: 98,
    before: `// VULN-XXE-001: external entities and DTDs are enabled for untrusted XML.
        var document = new XmlDocument
        {
            XmlResolver = new XmlUrlResolver()
        };
        document.LoadXml(request.Xml);`,
    after: `var document = new XmlDocument { XmlResolver = null };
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
        }`,
  },
  {
    file: operations, rule: 'S6444', line: 149,
    before: `// VULN-REGEX-001: attacker-controlled patterns run without a timeout.
        var matched = Regex.IsMatch(input, pattern);
        return Ok(new { matched });`,
    after: `try
        {
            var matched = Regex.IsMatch(input, pattern, RegexOptions.None, TimeSpan.FromMilliseconds(250));
            return Ok(new { matched });
        }
        catch (Exception error) when (error is RegexMatchTimeoutException or ArgumentException)
        {
            return BadRequest("Invalid or slow pattern.");
        }`,
  },
  {
    file: program, rule: 'S5122', line: 14,
    before: `// VULN-CORS-001: every origin, method, and header is trusted.
builder.Services.AddCors(options =>
{
    options.AddPolicy("DemoWideOpen", policy =>
        policy.AllowAnyOrigin()
            .AllowAnyMethod()
            .AllowAnyHeader());
});`,
    after: '// The demo has no cross-origin clients. Keep browser access same-origin.',
  },
];

export function planFixes(findings: SecurityFinding[]) {
  return fixes.filter(fix => findings.some(f => f.rule === `csharpsquid:${fix.rule}` &&
    f.file === fix.file && f.line === fix.line));
}

export function patchSource(file: string, source: string, plan: typeof fixes) {
  const crlf = source.includes('\r\n');
  let text = source.replaceAll('\r\n', '\n');
  for (const fix of plan.filter(f => f.file === file)) {
    const edits = [[fix.before, fix.after] as const];
    if (fix.rule === 'S5122') edits.push(['app.UseCors("DemoWideOpen");\n', '']);
    for (const [before, after] of edits) {
      if (text.split(before).length !== 2) throw new CandidateError('Source no longer matches the reviewed repair. Refresh the baseline.');
      text = text.replace(before, after);
    }
  }
  return crlf ? text.replaceAll('\n', '\r\n') : text;
}
