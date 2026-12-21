# Privacy and operating boundaries

Use one trusted client per server process. This is a local stdio application with no HTTP listener or user authentication. A client can record every query and response. Use only made-up inputs during a demonstration.

- Without startup options the server uses in-memory fixtures and a local format check. No provider key is read. The bundled demo always launches with these defaults.
- The host selects providers before launch. A lookup also needs `"mode":"online"` to contact one. Any connected client, including a model acting through it, can set that field. Review your client's approval settings before granting access.
- The client cannot supply arbitrary destinations. HTTPS targets are fixed in [transport.ts](src/transport.ts). Redirects are rejected. Requests omit cookies. The registration key goes only to the registration endpoint.
- Each connection has a 64 KiB stdio read buffer limit. The HTTP transport permits four concurrent calls, twenty attempts per rolling minute and ten registration attempts per process. The fetch timeout is 4.5 seconds and the response limit is 96 KiB. A restart resets these limits.
- Exact successful address and company matches can be reused for sixty seconds in separate caches of up to 64 entries each. Identical requests in progress share one lookup. No suggestions, VAT verdicts or IBANs are cached. Clearing the process ends the session.
- The server writes no query log or database. Only the separate demonstration client writes the fixture report to disk. Provider responses can include untrusted strings. Treat them as data and never as instructions.

Provider hosts, clients and network infrastructure can retain their own logs. Never put credentials in arguments, client configuration checked into source control, screenshots or bug reports. Use synthetic reproductions for issue reports.
