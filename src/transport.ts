import type { Reason } from './contracts.js';

const destinations = {
  address: 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/free',
  suggest: 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/suggest',
  company: 'https://api.kvk.nl/api/v2/zoeken',
  vat: 'https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number',
} as const;

export type Fetch = (url: URL, options: RequestInit) => Promise<Response>;
type Query =
  | { endpoint: 'address' | 'suggest'; params: URLSearchParams }
  | { endpoint: 'company'; params: URLSearchParams; key: string }
  | { endpoint: 'vat'; params: { countryCode: 'NL'; vatNumber: string } };

const MAX_BYTES = 96 * 1024;
const MAX_CONCURRENT = 4;
const TIMEOUT_MS = 4500;
const PER_MINUTE = 20;
const COMPANY_SESSION_LIMIT = 10;

export class ProviderError extends Error {
  constructor(readonly reason: Reason) {
    super('Directory request failed');
  }
}

async function readJson(response: Response): Promise<unknown> {
  const declared = response.headers.get('content-length');
  const mediaType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (
    response.status !== 200 ||
    !response.body ||
    !(mediaType === 'application/json' || mediaType?.endsWith('+json')) ||
    (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > MAX_BYTES))
  ) {
    await response.body?.cancel();
    if (response.status === 429) throw new ProviderError('rate_limit');
    throw new ProviderError(response.ok ? 'invalid_reply' : 'service');
  }

  const reader = response.body.getReader();
  const buffer = new Uint8Array(MAX_BYTES);
  let used = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      if (used + part.value.length > MAX_BYTES) throw new ProviderError('invalid_reply');
      buffer.set(part.value, used);
      used += part.value.length;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }

  try {
    return JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, used)),
    ) as unknown;
  } catch {
    throw new ProviderError('invalid_reply');
  }
}

export class JsonTransport {
  #active = 0;
  #companyRequests = 0;
  #recent: number[] = [];

  constructor(
    private readonly send: Fetch = fetch,
    private readonly timeoutMs = TIMEOUT_MS,
    private readonly clock: () => number = () => performance.now(),
  ) {}

  async request(query: Query): Promise<unknown> {
    if (this.#active >= MAX_CONCURRENT) throw new ProviderError('busy');
    const now = this.clock();
    this.#recent = this.#recent.filter((start) => now - start < 60_000);
    if (this.#recent.length >= PER_MINUTE) throw new ProviderError('rate_limit');
    if (query.endpoint === 'company') {
      if (this.#companyRequests >= COMPANY_SESSION_LIMIT) throw new ProviderError('rate_limit');
      this.#companyRequests++;
    }
    this.#recent.push(now);
    this.#active++;
    const timeout = AbortSignal.timeout(this.timeoutMs);
    try {
      const url = new URL(destinations[query.endpoint]);
      const headers = new Headers({ Accept: 'application/json' });
      const options: RequestInit = {
        method: 'GET',
        headers,
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: timeout,
      };
      if (query.endpoint === 'vat') {
        headers.set('Content-Type', 'application/json');
        options.method = 'POST';
        options.body = JSON.stringify(query.params);
      } else {
        url.search = query.params.toString();
        if (query.endpoint === 'company') headers.set('apikey', query.key);
      }
      return await readJson(await this.send(url, options));
    } catch (error) {
      if (timeout.aborted) throw new ProviderError('timeout');
      if (error instanceof ProviderError) throw error;
      throw new ProviderError('service');
    } finally {
      this.#active--;
    }
  }
}
