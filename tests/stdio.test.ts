import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  companyOutput,
  ibanOutput,
  lookupOutput,
  suggestOutput,
  vatOutput,
} from '../src/contracts.js';
import { withLocalServer } from '../src/session.js';

test('the real stdio process advertises exactly five closed-world tools by default', async () => {
  await withLocalServer(async (client) => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name).sort(), [
      'company_enrich',
      'iban_check',
      'nl_address_lookup',
      'nl_address_suggest',
      'vat_validate',
    ]);
    for (const tool of tools) {
      assert.equal(tool.annotations?.readOnlyHint, true);
      assert.equal(tool.annotations?.openWorldHint, false);
      assert.equal(tool.inputSchema.additionalProperties, false);
      assert.equal(tool.outputSchema?.type, 'object');
    }
    await client.ping();
  });
});

test('typed fixture data round-trips over the protocol and never echoes a bank account', async () => {
  await withLocalServer(async (client) => {
    async function call(name: string, args: Record<string, unknown>) {
      const reply = await client.callTool({ name, arguments: args });
      assert.ok(!reply.isError);
      assert.deepEqual(reply.content, [
        { type: 'text', text: JSON.stringify(reply.structuredContent) },
      ]);
      return reply.structuredContent;
    }
    const unit = { postcode: '0000 zz', houseNumber: 12 };
    const address = await call('nl_address_lookup', unit);
    assert.equal(lookupOutput.parse(address).result.status, 'ambiguous');
    const selected = lookupOutput.parse(
      await call('nl_address_lookup', { ...unit, addition: 'b' }),
    );
    assert.equal(selected.result.status, 'match');
    assert.equal(selected.result.address.addition, 'B');
    const suggestions = suggestOutput.parse(
      await call('nl_address_suggest', { query: 'Proefplein', limit: 2 }),
    );
    assert.equal(suggestions.result.status, 'matches');
    assert.equal(suggestions.result.labels.length, 2);
    const company = companyOutput.parse(await call('company_enrich', { kvkNumber: '00000000' }));
    assert.equal(company.result.status, 'match');
    assert.equal(company.source, 'fixture');
    const vat = vatOutput.parse(await call('vat_validate', { vat: 'NL000000000B02' }));
    assert.deepEqual(vat.result, { status: 'checked', valid: false });
    const iban = ibanOutput.parse(await call('iban_check', { iban: 'NL79DEMO0000000000' }));
    assert.deepEqual(iban, { source: 'local', result: { status: 'format_ok' } });
    const blocked = vatOutput.parse(
      await call('vat_validate', { vat: 'NL000000000B02', mode: 'online' }),
    );
    assert.deepEqual(blocked.result, { status: 'unavailable', reason: 'disabled' });
  });
});

test('invalid requests do not run and do not copy field values into error results', async () => {
  await withLocalServer(async (client) => {
    for (const [name, args] of [
      ['nl_address_lookup', { postcode: '0000ZZ', houseNumber: 0 }],
      ['nl_address_suggest', { query: '   ' }],
      ['nl_address_suggest', { query: 'oefenstad', limit: 8 }],
      ['company_enrich', { kvkNumber: '00000000', url: 'never-copy-me' }],
      ['vat_validate', { vat: 'never-copy-me' }],
      ['iban_check', { iban: 'never-copy-me!' }],
    ] as const) {
      const reply = await client.callTool({ name, arguments: args });
      assert.equal(reply.isError, true);
      assert.ok(!JSON.stringify(reply).includes('never-copy-me'));
    }
    await client.ping();
  });
});

test('a malformed startup option never prints its contents or a protocol banner', () => {
  const script = fileURLToPath(new URL('../src/cli.js', import.meta.url));
  const run = spawnSync(process.execPath, [script, '--providers=never-copy-me'], {
    env: {},
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(run.status, 1);
  assert.equal(run.stdout, '');
  assert.doesNotMatch(run.stderr, /never-copy-me/);
  assert.match(run.stderr, /Cannot start/);
});
