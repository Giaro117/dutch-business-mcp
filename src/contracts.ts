import { z } from 'zod';

export const providers = ['pdok', 'kvk', 'vies'] as const;
export type Provider = (typeof providers)[number];

const mode = z
  .enum(['offline', 'online'])
  .optional()
  .describe('Offline unless explicitly set to online. Live access also requires host permission.');
const postcode = z.string().regex(/^(?:[1-9][0-9]{3} ?[A-Za-z]{2}|0000 ?[Zz]{2})$/);
const houseNumber = z.number().int().min(1).max(99999);
const addition = z
  .string()
  .max(12)
  .regex(/^[0-9A-Za-z]+(?:-[0-9A-Za-z]+)?$/);

export const lookupInput = z.strictObject({
  postcode,
  houseNumber,
  addition: addition.optional(),
  mode,
});
export const suggestInput = z.strictObject({
  query: z
    .string()
    .min(3)
    .max(72)
    .regex(/^[\p{L}\d][\p{L}\p{M}\d .'-]*$/u),
  limit: z.number().int().min(1).max(5).optional(),
  mode,
});
export const companyInput = z.strictObject({
  kvkNumber: z.string().regex(/^\d{8}$/),
  mode,
});
export const vatInput = z.strictObject({
  vat: z.string().regex(/^[Nn][Ll]\d{9}[Bb]\d{2}$/),
  mode,
});
export const ibanInput = z.strictObject({
  iban: z
    .string()
    .min(1)
    .max(42)
    .regex(/^[a-zA-Z0-9 ]+$/),
});

export type LookupInput = z.infer<typeof lookupInput>;
export type SuggestInput = z.infer<typeof suggestInput>;
export type VatInput = z.infer<typeof vatInput>;
export type CompanyInput = z.infer<typeof companyInput>;
export type IbanInput = z.infer<typeof ibanInput>;

// Reject control characters, markup and bidi overrides from directory fields.
export const label = z
  .string()
  .min(1)
  .max(150)
  .regex(/^[^\p{Cc}\p{Cf}<>]+$/u);
export const address = z.strictObject({
  street: label,
  city: label,
  postcode,
  houseNumber,
  addition: addition.nullable(),
});
export type Address = z.infer<typeof address>;

const missing = z.strictObject({ status: z.literal('not_found') });
const ambiguous = z.strictObject({ status: z.literal('ambiguous') });
const failure = z.strictObject({
  status: z.literal('unavailable'),
  reason: z.enum([
    'disabled',
    'demo_input',
    'no_fixture',
    'busy',
    'service',
    'rate_limit',
    'timeout',
    'invalid_reply',
  ]),
});
export type Failure = z.infer<typeof failure>;
export type Reason = Failure['reason'];

export const lookupResult = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('match'), address }),
  missing,
  ambiguous,
  failure,
]);
export const suggestResult = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('matches'), labels: z.array(label).min(1).max(5) }),
  missing,
  failure,
]);
export const companyResult = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('match'), name: label, registrationType: label }),
  missing,
  ambiguous,
  failure,
]);
export const vatResult = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('checked'), valid: z.boolean() }),
  failure,
]);

export const lookupOutput = z.strictObject({
  source: z.enum(['fixture', 'pdok']),
  result: lookupResult,
});
export const suggestOutput = z.strictObject({
  source: z.enum(['fixture', 'pdok']),
  result: suggestResult,
});
export const companyOutput = z.strictObject({
  source: z.enum(['fixture', 'kvk']),
  result: companyResult,
});
export const vatOutput = z.strictObject({ source: z.enum(['fixture', 'vies']), result: vatResult });
export const ibanOutput = z.strictObject({
  source: z.literal('local'),
  result: z.strictObject({
    status: z.enum(['format_ok', 'invalid_structure', 'wrong_country', 'invalid_checksum']),
  }),
});

export type LookupResult = z.infer<typeof lookupResult>;
export type SuggestResult = z.infer<typeof suggestResult>;
export type CompanyResult = z.infer<typeof companyResult>;
export type VatResult = z.infer<typeof vatResult>;
export type IbanOutput = z.infer<typeof ibanOutput>;

export function unavailable(reason: Reason): Failure {
  return { status: 'unavailable', reason };
}
