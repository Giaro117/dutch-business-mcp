import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { Directory } from '../src/directory.js';
import { JsonTransport, ProviderError } from '../src/transport.js';

const query = { endpoint: 'address', params: new URLSearchParams() } as const;

test('requests reject redirects, never send cookies and cannot override the provider host', async () => {
  let sent: RequestInit | undefined;
  let destination: URL | undefined;
  const http = new JsonTransport(async (url, init) => {
    sent = init;
    destination = url;
    return new Response(null, { status: 302, headers: { location: 'https://example.invalid/' } });
  });
  await assert.rejects(http.request(query), { reason: 'service' });
  assert.equal(sent?.redirect, 'error');
  assert.equal(sent?.credentials, 'omit');
  assert.equal(sent?.referrerPolicy, 'no-referrer');
  assert.equal(destination?.host, 'api.pdok.nl');
});

test('chunked replies are capped even without a declared length', async () => {
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(new Uint8Array(8192));
    },
    cancel() {
      closed = true;
    },
  });
  const http = new JsonTransport(
    async () => new Response(stream, { headers: { 'Content-Type': 'application/json' } }),
  );
  await assert.rejects(http.request(query), { reason: 'invalid_reply' });
  assert.equal(closed, true);
});

test('invalid response encodings, media types, overstated lengths and busy providers fail closed', async () => {
  const json = { 'Content-Type': 'application/json' };
  for (const [response, reason] of [
    [new Response('wrong', { headers: json }), 'invalid_reply'],
    [new Response('{}', { headers: { ...json, 'Content-Length': '200000' } }), 'invalid_reply'],
    [new Response('{}', { headers: { 'Content-Type': 'text/html' } }), 'invalid_reply'],
    [new Response(Uint8Array.of(0xff), { headers: json }), 'invalid_reply'],
    [new Response('', { status: 429 }), 'rate_limit'],
    [new Response('', { status: 503 }), 'service'],
  ] as const) {
    const http = new JsonTransport(async () => response);
    await assert.rejects(http.request(query), { reason });
  }
});

test('an upstream error or timeout carries no raw URL, account number or provider message', async () => {
  const http = new JsonTransport(async (_url, options) => {
    await delay(1000, null, { signal: options.signal ?? undefined });
    return Response.json({});
  }, 20);
  await assert.rejects(
    http.request(query),
    (error) => error instanceof ProviderError && error.reason === 'timeout',
  );
  const broken = new JsonTransport(async () => {
    throw new Error('provider details must stay private');
  });
  const service = new Directory({ enabled: new Set(['vies']) }, broken);
  assert.deepEqual(await service.vat({ mode: 'online', vat: 'NL000000001B00' }), {
    source: 'vies',
    result: { status: 'unavailable', reason: 'service' },
  });
});

test('a fifth simultaneous request is refused and a finished request releases its slot', async () => {
  let release: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  const http = new JsonTransport(async () => {
    await promise;
    return Response.json({ ok: true });
  });
  const active = Array.from({ length: 4 }, () => http.request(query));
  try {
    await assert.rejects(http.request(query), { reason: 'busy' });
  } finally {
    release();
  }
  await Promise.all(active);
  assert.deepEqual(await http.request(query), { ok: true });
});

test('call limits count attempts and cap paid requests for the lifetime of one session', async () => {
  let clock = 0;
  let calls = 0;
  const transport = new JsonTransport(
    async () => {
      calls++;
      return Response.json({ ok: true });
    },
    500,
    () => clock,
  );
  for (let i = 0; i < 20; i++) await transport.request(query);
  await assert.rejects(transport.request(query), { reason: 'rate_limit' });
  clock += 60_000;
  await transport.request(query);
  const registration = {
    endpoint: 'company',
    key: randomUUID(),
    params: new URLSearchParams(),
  } as const;
  for (let i = 0; i < 10; i++) await transport.request(registration);
  clock += 60_000;
  await assert.rejects(transport.request(registration), { reason: 'rate_limit' });
  assert.equal(calls, 31);
});
