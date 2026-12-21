import { readFile, writeFile } from 'node:fs/promises';
import type { Client } from '@modelcontextprotocol/client';
import type { z } from 'zod';
import { companyOutput, ibanOutput, lookupOutput, suggestOutput, vatOutput } from './contracts.js';
import { type Line, render } from './report.js';
import { withLocalServer } from './session.js';

async function examples(client: Client): Promise<Line[]> {
  const rows: Line[] = [];
  async function call<T extends z.ZodType<{ source: string; result: { status: string } }>>(
    name: string,
    label: string,
    args: Record<string, unknown>,
    schema: T,
    describe: (result: z.output<T>['result']) => string,
  ) {
    const reply = await client.callTool({ name, arguments: args });
    if (reply.isError) throw new Error(`Unexpected failure in ${name}`);
    const data = schema.parse(reply.structuredContent);
    rows.push({
      name,
      label,
      source: data.source,
      status: data.result.status,
      detail: describe(data.result),
      response: data,
    });
  }

  await call(
    'nl_address_suggest',
    'Find a street',
    { query: 'Proefplein' },
    suggestOutput,
    (result) =>
      result.status === 'matches'
        ? `${result.labels.length} suggestions for Proefplein`
        : 'No suggestions',
  );
  await call(
    'nl_address_lookup',
    'Resolve a unit',
    { postcode: '0000ZZ', houseNumber: 12 },
    lookupOutput,
    (result) =>
      result.status === 'ambiguous' ? 'More than one unit at number 12' : 'Check the postcode',
  );
  await call(
    'nl_address_lookup',
    'Add the suffix',
    { postcode: '0000ZZ', houseNumber: 12, addition: 'B' },
    lookupOutput,
    (result) =>
      result.status === 'match'
        ? `${result.address.street} ${result.address.houseNumber}${result.address.addition}, ${result.address.city}`
        : 'No single match',
  );
  await call(
    'company_enrich',
    'Main establishment',
    { kvkNumber: '00000000' },
    companyOutput,
    (result) => (result.status === 'match' ? result.name : 'No single company'),
  );
  await call('vat_validate', 'VAT status', { vat: 'NL000000000B02' }, vatOutput, (result) =>
    result.status === 'checked'
      ? result.valid
        ? 'Positive test case'
        : 'Negative test case'
      : 'No verdict',
  );
  await call(
    'iban_check',
    'IBAN structure',
    { iban: 'NL79 DEMO 0000 0000 00' },
    ibanOutput,
    (result) =>
      result.status === 'format_ok' ? 'Dutch format and checksum match' : 'Review input',
  );
  return rows;
}

const rows = await withLocalServer(examples);
for (const row of rows) {
  process.stdout.write(`${row.name.padEnd(21)} ${row.status.padEnd(11)} ${row.detail}\n`);
}
const css = await readFile(new URL('../../src/report.css', import.meta.url), 'utf8');
await writeFile(new URL('../demo.html', import.meta.url), render(rows, css));
process.stdout.write('Open build/demo.html for the responses.\n');
