# Optional provider adapters

## Enabling a provider

For a client that permits online lookups, append `--providers=pdok,vies` after the compiled script path. Use only the providers you intend to contact. The server rejects unknown and duplicate options. Calls without `"mode":"online"` still use fixtures. If the requested provider is disabled, the result is `unavailable` with reason `disabled`.

The optional `kvk` flag requires a host-managed `KVK_API_KEY` in the child process environment. Registration queries may incur charges. Check subscription terms and the basis for sharing the requested data first. No provider account or credential is required for the tests.

## Data flow

| Tool | Fields shared in online mode | Returned data |
| --- | --- | --- |
| Address lookup | [PDOK](https://www.pdok.nl/pdok-locatieserver) receives postcode and house number. Suffix matching happens locally | A single normalized address, or an explicit uncertainty result |
| Address suggestions | PDOK receives search text and the maximum result count | Up to five distinct address labels |
| Company enrichment | [KVK Zoeken v2](https://developers.kvk.nl/nl/documentation/zoeken-api) receives the registration number and a main-establishment filter | Name and registration type only |
| Dutch VAT | [VIES](https://ec.europa.eu/taxation_customs/vies/#/technical-information) receives NL and the VAT number | A boolean only for consistent checked results |
| IBAN | No remote request | Local [Dutch structure](https://www.betaalvereniging.nl/kennisbank/iban-en-bic/iban/) and [checksum](https://www.betaalvereniging.nl/kennisbank/iban-en-bic/uitgifte-nederlands-iban/) status |

Postal lookup requests at most 20 candidates. If more exist, the response stays ambiguous. A suffix containing both a house letter and an addition uses a hyphen, as in `A-3`. If returned fields do not agree with the request, the service returns `unavailable` instead of guessing. Suggestions are labels only.

## Limits of the demonstration

The adapters target public API descriptions and are tested against local response fixtures. Remote availability, subscriptions and current field names are outside that test boundary. An online service failure never falls back to a fictional record. The internal [contracts](../src/contracts.ts) separate missing data, incomplete provider responses, timeouts and rate limits. A cached result is never evidence for a consequential business decision.
