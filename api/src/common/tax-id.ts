import { ValidateBy, type ValidationOptions } from 'class-validator';

// Check digit for CPF/CNPJ: sum(digit * weight) mod 11, <2 → 0, else 11 - rest.
const checkDigit = (digits: string, weights: number[]) => {
  const rest =
    weights.reduce((sum, w, i) => sum + Number(digits[i]) * w, 0) % 11;
  return rest < 2 ? 0 : 11 - rest;
};

const valid = (d: string, len: number, w1: number[], w2: number[]) =>
  d.length === len &&
  !/^(\d)\1+$/.test(d) &&
  checkDigit(d, w1) === Number(d[len - 2]) &&
  checkDigit(d, w2) === Number(d[len - 1]);

const CPF1 = [10, 9, 8, 7, 6, 5, 4, 3, 2];
const CPF2 = [11, ...CPF1];
const CNPJ1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const CNPJ2 = [6, ...CNPJ1];

/** CPF (11 digits) or CNPJ (14 digits), with or without the usual mask. */
export function isValidTaxId(value: string): boolean {
  if (/[^\d.\-/\s]/.test(value)) return false;
  const d = value.replace(/\D/g, '');
  return valid(d, 11, CPF1, CPF2) || valid(d, 14, CNPJ1, CNPJ2);
}

export const IsTaxId = (options?: ValidationOptions) =>
  ValidateBy(
    {
      name: 'isTaxId',
      validator: {
        validate: (v: unknown) => typeof v === 'string' && isValidTaxId(v),
        defaultMessage: () => '$property must be a valid CPF or CNPJ',
      },
    },
    options,
  );
