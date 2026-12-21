import {
  type Address,
  type CompanyInput,
  type CompanyResult,
  type LookupInput,
  type LookupResult,
  type SuggestInput,
  type SuggestResult,
  unavailable,
  type VatInput,
  type VatResult,
} from './contracts.js';

const addresses: Address[] = [
  { postcode: '0000ZZ', houseNumber: 8, addition: null, street: 'Proefplein', city: 'Oefenstad' },
  { postcode: '0000ZZ', houseNumber: 12, addition: 'A', street: 'Proefplein', city: 'Oefenstad' },
  { postcode: '0000ZZ', houseNumber: 12, addition: 'B', street: 'Proefplein', city: 'Oefenstad' },
  {
    postcode: '0000ZZ',
    houseNumber: 20,
    addition: null,
    street: 'Voorbeeldkade',
    city: 'Oefenstad',
  },
];

export function compact(postcode: string): string {
  return postcode.replaceAll(' ', '').toUpperCase();
}

export function resolveRows(rows: Address[], input: LookupInput): LookupResult {
  const matches = rows.filter(
    (row) =>
      compact(row.postcode) === compact(input.postcode) &&
      row.houseNumber === input.houseNumber &&
      (input.addition === undefined || row.addition === input.addition.toUpperCase()),
  );
  if (matches.length === 0) return { status: 'not_found' };
  const [first] = matches;
  if (!first || matches.length !== 1) return { status: 'ambiguous' };
  return { status: 'match', address: { ...first } };
}

export function offlineLookup(input: LookupInput): LookupResult {
  return resolveRows(addresses, input);
}

export function offlineSuggest(input: SuggestInput): SuggestResult {
  const words = input.query.toLowerCase().trim().split(/\s+/);
  const labels = addresses
    .map(
      ({ street, houseNumber, addition, postcode, city }) =>
        `${street} ${houseNumber}${addition ?? ''}, ${postcode} ${city}`,
    )
    .filter((value) => words.every((word) => value.toLowerCase().includes(word)))
    .slice(0, input.limit ?? 5);
  return labels.length ? { status: 'matches', labels } : { status: 'not_found' };
}

export function offlineCompany(input: CompanyInput): CompanyResult {
  return input.kvkNumber === '00000000'
    ? { status: 'match', name: 'Voorbeeld Werkplaats', registrationType: 'hoofdvestiging' }
    : { status: 'not_found' };
}

export function offlineVat(input: VatInput): VatResult {
  switch (input.vat.toUpperCase()) {
    case 'NL000000000B01':
      return { status: 'checked', valid: true };
    case 'NL000000000B02':
      return { status: 'checked', valid: false };
    default:
      return unavailable('no_fixture');
  }
}
