import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { permissions } from '../src/access.js';
import { Directory } from '../src/directory.js';
import { type Fetch, JsonTransport } from '../src/transport.js';

function directory(send: Fetch, temporary = randomUUID()) {
  const access = permissions(['--providers=pdok,vies,kvk'], () => temporary);
  return new Directory(access, new JsonTransport(send));
}

const lookup = { postcode: '9999 zz', houseNumber: 98765, mode: 'online' } as const;
const sample = {
  type: 'adres',
  postcode: '9999ZZ',
  huisnummer: 98765,
  straatnaam: 'Voorbeeldstraat',
  woonplaatsnaam: 'Oefenstad',
  huisletter: 'A',
  huisnummertoevoeging: '3',
  extra: 'unneeded',
};

function locations(docs: unknown[], numFound = docs.length) {
  return Response.json({ response: { docs, numFound } });
}

test('address lookup is exact, handles suffixes, and coalesces duplicate requests', async () => {
  const recorded: URL[] = [];
  const service = directory(async (url) => {
    recorded.push(url);
    return locations([sample, { ...sample, huisletter: 'B' }]);
  });
  const [first, copy] = await Promise.all([service.lookup(lookup), service.lookup(lookup)]);
  assert.deepEqual(first, copy);
  assert.equal(first.result.status, 'ambiguous');
  assert.equal(recorded.length, 1);
  await service.lookup(lookup);
  assert.equal(recorded.length, 2);
  const input = { ...lookup, addition: 'a-3' };
  const exact = await service.lookup(input);
  assert.deepEqual(exact, {
    source: 'pdok',
    result: {
      status: 'match',
      address: {
        postcode: '9999ZZ',
        houseNumber: 98765,
        street: 'Voorbeeldstraat',
        city: 'Oefenstad',
        addition: 'A-3',
      },
    },
  });
  assert.deepEqual(await service.lookup({ ...input, postcode: '9999ZZ', addition: 'A-3' }), exact);
  assert.equal(recorded.length, 3);
  const [url] = recorded;
  assert.ok(url);
  assert.equal(url.origin, 'https://api.pdok.nl');
  assert.deepEqual(url.searchParams.getAll('fq'), [
    'type:adres',
    'postcode:9999ZZ',
    'huisnummer:98765',
  ]);
});

test('a wrong house number, clipped response or malformed label is not a definitive miss', async () => {
  for (const response of [
    locations([{ ...sample, huisnummer: 99 }]),
    locations([sample], 2),
    locations([{ ...sample, straatnaam: '<not a street>' }]),
    locations([{ ...sample, woonplaatsnaam: 'unsafe\u202e' }]),
  ]) {
    const service = directory(async () => response);
    assert.deepEqual((await service.lookup(lookup)).result, {
      status: 'unavailable',
      reason: 'invalid_reply',
    });
  }
  const missing = directory(async () => locations([]));
  assert.equal((await missing.lookup(lookup)).result.status, 'not_found');
});

test('suggestions return bounded, unique labels, never the source records', async () => {
  const queries: URL[] = [];
  const service = directory(async (url) => {
    queries.push(url);
    const item = { type: 'adres', weergavenaam: 'Fictieve kade, Oefenstad', metadata: 'unneeded' };
    return locations([item, item], 4);
  });
  const result = await service.suggest({ query: 'Fictieve kade', limit: 2, mode: 'online' });
  assert.deepEqual(result.result, { status: 'matches', labels: ['Fictieve kade, Oefenstad'] });
  assert.equal(queries[0]?.searchParams.get('q'), 'Fictieve kade');
  assert.equal(queries[0]?.searchParams.get('rows'), '2');
});

test('the host key only travels to the company endpoint and returned fields are minimized', async () => {
  const key = randomUUID();
  const requests: { url: URL; headers: Headers }[] = [];
  const kvkNumber = '00000001';
  const service = directory(async (url, options) => {
    requests.push({ url, headers: new Headers(options.headers) });
    if (url.hostname === 'api.kvk.nl')
      return Response.json({
        totaal: 1,
        resultaten: [
          {
            kvkNummer: kvkNumber,
            naam: 'Voorbeeldhandel',
            type: 'hoofdvestiging',
            adres: 'unneeded',
          },
        ],
      });
    return locations([]);
  }, key);
  const result = await service.company({ kvkNumber, mode: 'online' });
  assert.deepEqual(result, {
    source: 'kvk',
    result: { status: 'match', name: 'Voorbeeldhandel', registrationType: 'hoofdvestiging' },
  });
  await service.lookup(lookup);
  assert.equal(requests.length, 2);
  assert.equal(requests[0]?.url.origin, 'https://api.kvk.nl');
  assert.equal(requests[0]?.headers.get('apikey'), key);
  assert.ok(!requests[0]?.url.href.includes(key));
  assert.equal(requests[1]?.headers.get('apikey'), null);
  assert.ok(!JSON.stringify(result).includes(key));
});

test('a registration mismatch is an upstream error and is never cached', async () => {
  const row = { kvkNummer: '00000002', naam: 'Oefenhandel', type: 'hoofdvestiging' };
  let attempts = 0;
  const service = directory(async () =>
    Response.json(
      ++attempts === 1 ? { totaal: 1, resultaten: [row] } : { totaal: 0, resultaten: [] },
    ),
  );
  const input = { kvkNumber: '00000001', mode: 'online' } as const;
  assert.deepEqual((await service.company(input)).result, {
    status: 'unavailable',
    reason: 'invalid_reply',
  });
  assert.equal((await service.company(input)).result.status, 'not_found');
});

test('VIES outages and conflicting verdicts stay distinct from a negative result', async () => {
  const replies = [
    { isValid: false, userError: 'MS_UNAVAILABLE' },
    { isValid: true, userError: 'INVALID' },
    { isValid: false, userError: 'INVALID', countryCode: 'BE' },
    { isValid: false, userError: 'INVALID' },
    { isValid: true, userError: 'VALID', name: 'unneeded', address: 'unneeded' },
  ];
  const seen: { url: URL; options: RequestInit }[] = [];
  const service = directory(async (url, options) => {
    seen.push({ url, options });
    return Response.json(replies.shift());
  });
  const read = async () => (await service.vat({ vat: 'nl000000001b00', mode: 'online' })).result;
  assert.deepEqual(await read(), { status: 'unavailable', reason: 'service' });
  assert.deepEqual(await read(), { status: 'unavailable', reason: 'service' });
  assert.deepEqual(await read(), { status: 'unavailable', reason: 'invalid_reply' });
  assert.deepEqual(await read(), { status: 'checked', valid: false });
  assert.deepEqual(await read(), { status: 'checked', valid: true });
  assert.equal(seen.length, 5);
  for (const { url, options } of seen) {
    assert.equal(url.origin, 'https://ec.europa.eu');
    assert.equal(url.search, '');
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(String(options.body)), {
      countryCode: 'NL',
      vatNumber: '000000001B00',
    });
    assert.equal(new Headers(options.headers).get('apikey'), null);
  }
});
