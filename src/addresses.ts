import { z } from 'zod';
import {
  address,
  type LookupInput,
  type LookupResult,
  label,
  type SuggestInput,
  type SuggestResult,
  unavailable,
} from './contracts.js';
import { compact, resolveRows } from './fixtures.js';
import type { JsonTransport } from './transport.js';

const MAX_CANDIDATES = 20;
const row = z.object({
  type: z.literal('adres'),
  postcode: z.string().max(7),
  huisnummer: z.number().int(),
  huisletter: z.string().max(1).nullish(),
  huisnummertoevoeging: z.string().max(10).nullish(),
  straatnaam: label,
  woonplaatsnaam: label,
});
const collection = z.object({
  response: z.object({
    numFound: z.number().int().min(0),
    docs: z.array(row).max(MAX_CANDIDATES),
  }),
});

export async function lookup(client: JsonTransport, input: LookupInput): Promise<LookupResult> {
  const postcode = compact(input.postcode);
  const params = new URLSearchParams({
    q: `${postcode} ${input.houseNumber}`,
    fl: 'type,postcode,huisnummer,huisletter,huisnummertoevoeging,straatnaam,woonplaatsnaam',
    fq: 'type:adres',
    rows: String(MAX_CANDIDATES),
  });
  params.append('fq', `postcode:${postcode}`);
  params.append('fq', `huisnummer:${input.houseNumber}`);
  const reply = collection.safeParse(await client.request({ endpoint: 'address', params }));
  if (!reply.success) return unavailable('invalid_reply');
  const { docs, numFound } = reply.data.response;
  if (docs.length !== Math.min(numFound, MAX_CANDIDATES)) return unavailable('invalid_reply');
  if (numFound > MAX_CANDIDATES) return { status: 'ambiguous' };
  const candidates = [];
  for (const item of docs) {
    const addition = [item.huisletter, item.huisnummertoevoeging]
      .filter(Boolean)
      .join('-')
      .toUpperCase();
    const parsed = address.safeParse({
      postcode: compact(item.postcode),
      houseNumber: item.huisnummer,
      addition: addition || null,
      street: item.straatnaam,
      city: item.woonplaatsnaam,
    });
    if (
      !parsed.success ||
      parsed.data.postcode !== postcode ||
      parsed.data.houseNumber !== input.houseNumber
    ) {
      return unavailable('invalid_reply');
    }
    candidates.push(parsed.data);
  }
  return resolveRows(candidates, input);
}

const suggestions = z.object({
  response: z.object({
    numFound: z.number().int().min(0),
    docs: z.array(z.object({ type: z.literal('adres'), weergavenaam: label })).max(5),
  }),
});

export async function suggest(client: JsonTransport, input: SuggestInput): Promise<SuggestResult> {
  const limit = input.limit ?? 5;
  const params = new URLSearchParams({
    q: input.query.trim(),
    fl: 'type,weergavenaam',
    fq: 'type:adres',
    rows: String(limit),
  });
  const reply = suggestions.safeParse(await client.request({ endpoint: 'suggest', params }));
  if (!reply.success) return unavailable('invalid_reply');
  const { docs, numFound } = reply.data.response;
  if (docs.length !== Math.min(limit, numFound)) return unavailable('invalid_reply');
  const labels = [...new Set(docs.map((doc) => doc.weergavenaam))];
  return labels.length === 0 ? { status: 'not_found' } : { status: 'matches', labels };
}
