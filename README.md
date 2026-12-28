# Dutch business tools for MCP

[![Checks](https://github.com/Giaro117/dutch-business-mcp/actions/workflows/checks.yml/badge.svg)](https://github.com/Giaro117/dutch-business-mcp/actions/workflows/checks.yml)

A small TypeScript server for looking up Dutch addresses and businesses, checking VAT IDs and inspecting IBAN structure. It runs over standard input and output. The default session needs no API keys, network service or language model.

**Node.js 24 · TypeScript · MCP SDK · Zod**

[Mobile report](docs/images/mobile.png) · [Privacy and provider limits](SECURITY.md) · [Provider contracts](docs/providers.md)

![Six responses from the local MCP client, including an ambiguous address resolved by a suffix](docs/images/overview.png)

## Try the offline client

Use Node.js 24.14 or later in the 24.x line.

```sh
npm ci --ignore-scripts
npm run build
npm run demo
```

Open `build/demo.html`. Expand a row to see its structured response. The [client](src/session.ts) launches the compiled server through stdio and makes six actual tool calls. The report is a static file generated from those responses.

| Tool | Example input | What to look for |
| --- | --- | --- |
| `nl_address_suggest` | `{"query":"Proefplein","limit":3}` | A short list of display labels |
| `nl_address_lookup` | `{"postcode":"0000ZZ","houseNumber":12}` | Two possible units. Add `"addition":"B"` to resolve one |
| `company_enrich` | `{"kvkNumber":"00000000"}` | The fictional workshop and its establishment type |
| `vat_validate` | `{"vat":"NL000000000B02"}` | A negative test result. The B01 fixture is positive |
| `iban_check` | `{"iban":"NL79 DEMO 0000 0000 00"}` | A local structure and checksum result with no account number in the response |

The sample postcode, registration, VAT IDs and bank code were made for these examples. Every response contains a source and a typed result. A missing record, an ambiguous address and a failed provider call are separate outcomes. Only a `checked` VAT result has a validity flag.

## Connect another client

Use the compiled entry point directly. Package-manager banners on stdout can interrupt protocol messages. Adapt the path to your checkout and the configuration syntax to your client.

```json
{
  "mcpServers": {
    "dutch-business": {
      "command": "node",
      "args": ["/absolute/path/to/dutch-business-mcp/build/src/cli.js"]
    }
  }
}
```

Running `node build/src/cli.js` in a terminal waits for MCP messages. Use `npm run demo` for a readable walkthrough.

## Verification

```sh
npm run check
npm audit
```

GitHub runs the same `npm run check` on every pull request and on `master` and `develop`. See the [workflow](.github/workflows/checks.yml). A second [workflow](.github/workflows/audit.yml) checks the locked packages for known vulnerabilities on every change and every Monday.

The checks run Biome, strict TypeScript, a build, Node tests and the local client. [Protocol tests](tests/stdio.test.ts) use a real child process. [Provider tests](tests/providers.test.ts) use simulated HTTP responses. [Transport tests](tests/transport.test.ts) cover size limits, busy services, timeouts and redirects.

Online adapters require explicit host and call settings. Their current behaviour against live providers has not been verified. Keep the defaults for portfolio review. This tool cannot verify bank account ownership, authorise payments or make a tax determination.

See the [source and dependency notices](NOTICE.md). Released under the [MIT License](LICENSE).
