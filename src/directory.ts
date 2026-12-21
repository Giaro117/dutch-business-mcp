import type { Access } from './access.js';
import { lookup, suggest } from './addresses.js';
import { RecentMatches } from './cache.js';
import {
  type CompanyInput,
  type CompanyResult,
  type Failure,
  type LookupInput,
  type LookupResult,
  type Provider,
  type SuggestInput,
  unavailable,
  type VatInput,
} from './contracts.js';
import { compact, offlineCompany, offlineLookup, offlineSuggest, offlineVat } from './fixtures.js';
import { checkVat, company } from './register.js';
import { JsonTransport, ProviderError } from './transport.js';

export class Directory {
  readonly #addresses = new RecentMatches<LookupResult>();
  readonly #companies = new RecentMatches<CompanyResult>();

  constructor(
    private readonly access: Access,
    private readonly http = new JsonTransport(),
  ) {}

  async #resolve<P extends Provider, T>(
    provider: P,
    mode: 'offline' | 'online' | undefined,
    example: boolean,
    offline: () => T,
    online: () => Promise<T>,
  ): Promise<{ source: 'fixture' | P; result: T | Failure }> {
    if (mode !== 'online') return { source: 'fixture', result: offline() };
    if (!this.access.enabled.has(provider))
      return { source: provider, result: unavailable('disabled') };
    if (example) return { source: provider, result: unavailable('demo_input') };
    try {
      return { source: provider, result: await online() };
    } catch (error) {
      const reason = error instanceof ProviderError ? error.reason : 'service';
      return { source: provider, result: unavailable(reason) };
    }
  }

  async lookup(input: LookupInput) {
    const code = compact(input.postcode);
    const key = `${code}:${input.houseNumber}:${input.addition?.toUpperCase() ?? ''}`;
    return this.#resolve(
      'pdok',
      input.mode,
      code === '0000ZZ',
      () => offlineLookup(input),
      () => this.#addresses.get(key, () => lookup(this.http, input)),
    );
  }

  async suggest(input: SuggestInput) {
    const demo = /proefplein|voorbeeldkade|oefenstad|0000 ?zz/i.test(input.query);
    return this.#resolve(
      'pdok',
      input.mode,
      demo,
      () => offlineSuggest(input),
      () => suggest(this.http, input),
    );
  }

  async company(input: CompanyInput) {
    const { kvkNumber } = input;
    const key = this.access.kvkKey;
    return this.#resolve(
      'kvk',
      input.mode,
      kvkNumber === '00000000',
      () => offlineCompany(input),
      async () => {
        if (!key) return unavailable('disabled');
        return this.#companies.get(kvkNumber, () => company(this.http, key, kvkNumber));
      },
    );
  }

  async vat(input: VatInput) {
    return this.#resolve(
      'vies',
      input.mode,
      input.vat.toUpperCase().startsWith('NL000000000'),
      () => offlineVat(input),
      () => checkVat(this.http, input.vat.toUpperCase()),
    );
  }
}
