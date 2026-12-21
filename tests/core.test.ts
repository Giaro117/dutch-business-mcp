import assert from 'node:assert/strict';
import { test } from 'node:test';
import { permissions } from '../src/access.js';
import { RecentMatches } from '../src/cache.js';
import { Directory } from '../src/directory.js';
import { inspectIban } from '../src/iban.js';
import { render } from '../src/report.js';
import { JsonTransport } from '../src/transport.js';

test('the registration lookup is the only option that requests a host key', () => {
  const never = () => assert.fail('Unrequested provider');
  assert.equal(permissions([], never).enabled.size, 0);
  assert.deepEqual([...permissions(['--providers=pdok,vies'], never).enabled], ['pdok', 'vies']);
  assert.throws(() => permissions(['--providers=kvk'], () => undefined), /configuration/);
  for (const args of [
    ['--unknown'],
    ['--providers=pdok,pdok'],
    ['--providers=vies', 'extra'],
    ['--providers='],
  ]) {
    assert.throws(() => permissions(args, never));
  }
});

test('online calls require host and caller permission, and exact fixture identifiers stay local', async () => {
  let sent = 0;
  const http = new JsonTransport(async () => {
    sent++;
    return Response.json({});
  });
  const service = new Directory({ enabled: new Set(['pdok', 'kvk', 'vies']) }, http);
  const look = await service.lookup({ postcode: '9999ZZ', houseNumber: 85 });
  assert.deepEqual(look, { source: 'fixture', result: { status: 'not_found' } });
  assert.equal((await service.suggest({ query: 'Oefenstad' })).source, 'fixture');
  assert.equal((await service.company({ kvkNumber: '00000000' })).source, 'fixture');
  assert.equal((await service.vat({ vat: 'NL000000000B03' })).result.status, 'unavailable');
  const replies = await Promise.all([
    service.vat({ mode: 'online', vat: 'NL000000000B01' }),
    service.lookup({ mode: 'online', postcode: '0000 zz', houseNumber: 8 }),
    service.suggest({ mode: 'online', query: 'Proefplein' }),
    service.company({ mode: 'online', kvkNumber: '00000000' }),
  ]);
  for (const reply of replies)
    assert.deepEqual(reply.result, { status: 'unavailable', reason: 'demo_input' });
  assert.equal(sent, 0);
});

test('the Dutch IBAN inspection checks shape and rolling remainder without returning identifiers', () => {
  for (const [iban, status] of [
    ['nl79 demo 0000 0000 00', 'format_ok'],
    ['NL79DEMO0000000001', 'invalid_checksum'],
    ['NL00DEMO0000000000', 'invalid_checksum'],
    ['NL79DEMO000000000', 'invalid_structure'],
    ['NL79DEM00000000000', 'invalid_structure'],
    ['BE00DEMO0000000000', 'wrong_country'],
  ] as const)
    assert.deepEqual(inspectIban({ iban }), { source: 'local', result: { status } });
});

test('only unambiguous records are reused, for at most a minute, and clients cannot change the stored result', async () => {
  let time = 200;
  let reads = 0;
  const cache = new RecentMatches<{ status: string; label: string }>(() => time);
  const load = async () => ({ status: 'match', label: String(++reads) });
  const [first, second] = await Promise.all([cache.get('a', load), cache.get('a', load)]);
  first.label = 'edited';
  assert.equal(second.label, '1');
  assert.equal((await cache.get('a', load)).label, '1');
  time += 60_000;
  assert.equal((await cache.get('a', load)).label, '2');
  for (const status of ['unavailable', 'ambiguous', 'not_found']) {
    await cache.get(status, async () => ({ status, label: 'negative' }));
    assert.equal((await cache.get(status, load)).status, 'match');
  }
  await assert.rejects(
    cache.get('err', async () => {
      throw new Error('temporary');
    }),
  );
  assert.equal((await cache.get('err', load)).status, 'match');
});

test('the 65th distinct lookup evicts the oldest record', async () => {
  const cache = new RecentMatches<{ status: 'match'; id: number }>();
  let id = 0;
  const load = async () => ({ status: 'match' as const, id: ++id });
  for (let i = 0; i < 65; i++) await cache.get(String(i), load);
  assert.equal((await cache.get('1', load)).id, 2);
  assert.equal((await cache.get('0', load)).id, 66);
});

test('the static HTML report escapes labels and response text and contains no scripts', () => {
  const tag = '<img src=x>';
  const html = render(
    [
      {
        name: tag,
        label: tag,
        source: 'fixture',
        status: tag,
        detail: tag,
        response: { value: tag },
      },
    ],
    '',
  );
  assert.doesNotMatch(html, /<img|<script/);
  assert.match(html, /&lt;img src=x&gt;/);
});
