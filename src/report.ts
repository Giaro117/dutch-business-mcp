export interface Line {
  name: string;
  label: string;
  source: string;
  status: string;
  detail: string;
  response: unknown;
}

function escapeText(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function section(row: Line, index: number): string {
  return `<details>
    <summary>
      <span class="num" aria-hidden="true">0${index + 1}</span>
      <span class="tool"><strong>${escapeText(row.label)}</strong><code>${escapeText(row.name)}</code></span>
      <span class="result">${escapeText(row.detail)}</span>
      <span class="status ${row.status === 'ambiguous' ? 'review' : 'ok'}">${escapeText(row.status)}</span>
      <span class="toggle" aria-hidden="true"></span>
    </summary>
    <pre>${escapeText(JSON.stringify(row.response, null, 2))}</pre>
  </details>`;
}

export function render(rows: Line[], css: string): string {
  const fixtures = rows.filter((row) => row.source === 'fixture').length;
  const local = rows.filter((row) => row.source === 'local').length;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <meta name="robots" content="noindex">
  <title>Dutch business tools · Offline report</title>
  <style>${css}</style>
</head>
<body>
  <header>
    <div class="width masthead">
      <span class="mark" aria-hidden="true">NL</span>
      <strong>Dutch business tools</strong>
      <span class="offline">Offline session</span>
    </div>
  </header>
  <main class="width">
    <div class="intro">
      <div>
        <p class="eyebrow">Model Context Protocol / stdio</p>
        <h1>Directory checks</h1>
        <p>These calls ran against the local server. Open a row to inspect the exact response.</p>
      </div>
      <div class="counts">
        <div><b>${fixtures}</b>Fixtures</div>
        <div><b>${local}</b>Local</div>
        <div><b>${rows.length - fixtures - local}</b>External</div>
      </div>
    </div>
    <section aria-label="Tool responses">
      <div class="titles" aria-hidden="true"><span>#</span><span>Tool</span><span>Result</span><span>Status</span></div>
      ${rows.map(section).join('\n')}
    </section>
    <p class="foot">All examples are fictional. A format check cannot establish account ownership or registration.</p>
  </main>
</body>
</html>`;
}
