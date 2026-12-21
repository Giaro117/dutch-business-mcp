import { z } from 'zod';
import { type CompanyResult, label, unavailable, type VatResult } from './contracts.js';
import type { JsonTransport } from './transport.js';

const entry = z.object({
  kvkNummer: z.string().regex(/^\d{8}$/),
  naam: label,
  type: z.enum(['hoofdvestiging', 'nevenvestiging', 'rechtspersoon']),
});
const listings = z.object({
  totaal: z.number().int().min(0),
  resultaten: z.array(entry).max(2),
});

export async function company(
  client: JsonTransport,
  key: string,
  number: string,
): Promise<CompanyResult> {
  const params = new URLSearchParams({
    kvkNummer: number,
    type: 'hoofdvestiging',
    resultatenPerPagina: '2',
  });
  const parsed = listings.safeParse(await client.request({ endpoint: 'company', params, key }));
  if (!parsed.success) return unavailable('invalid_reply');
  const { totaal: count, resultaten: rows } = parsed.data;
  if (count === 0 && rows.length === 0) return { status: 'not_found' };
  if (
    rows.length !== Math.min(count, 2) ||
    rows.some((row) => row.kvkNummer !== number || row.type !== 'hoofdvestiging')
  ) {
    return unavailable('invalid_reply');
  }
  if (count > 1) return { status: 'ambiguous' };
  const [first] = rows;
  if (!first) return unavailable('invalid_reply');
  return { status: 'match', name: first.naam, registrationType: first.type };
}

const assessment = z.object({
  isValid: z.boolean(),
  userError: z.string().min(1).max(64),
  countryCode: z.string().optional(),
  vatNumber: z.string().optional(),
});

export async function checkVat(client: JsonTransport, vat: string): Promise<VatResult> {
  const params = { countryCode: 'NL', vatNumber: vat.slice(2) } as const;
  const parsed = assessment.safeParse(await client.request({ endpoint: 'vat', params }));
  if (!parsed.success) return unavailable('invalid_reply');
  const { isValid, userError, countryCode, vatNumber } = parsed.data;
  if (
    (countryCode !== undefined && countryCode !== params.countryCode) ||
    (vatNumber !== undefined && vatNumber !== params.vatNumber)
  )
    return unavailable('invalid_reply');
  if (userError === 'VALID' && isValid) return { status: 'checked', valid: true };
  if (userError === 'INVALID' && !isValid) return { status: 'checked', valid: false };
  return unavailable('service');
}
