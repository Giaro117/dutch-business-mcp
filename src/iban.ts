import type { IbanInput, IbanOutput } from './contracts.js';

type Status = IbanOutput['result']['status'];

function check(normalized: string): Status {
  if (!normalized.startsWith('NL')) return 'wrong_country';
  if (!/^NL\d{2}[A-Z]{4}\d{10}$/.test(normalized)) return 'invalid_structure';

  const checkDigits = Number(normalized.slice(2, 4));
  if (checkDigits < 2 || checkDigits > 98) return 'invalid_checksum';

  // Keep a rolling remainder rather than converting the entire number to a float.
  const rearranged = normalized.slice(4) + normalized.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const letter = char >= 'A';
    const value = letter ? char.charCodeAt(0) - 55 : Number(char);
    remainder = (remainder * (letter ? 100 : 10) + value) % 97;
  }
  return remainder === 1 ? 'format_ok' : 'invalid_checksum';
}

export function inspectIban({ iban }: IbanInput): IbanOutput {
  return { source: 'local', result: { status: check(iban.replaceAll(' ', '').toUpperCase()) } };
}
