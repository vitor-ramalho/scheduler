// Candidate digit strings to match a phone against stored clients. First item is
// the national number (no 55). Variants: with/without 55, with/without the mobile
// 9 after the 2-digit DDD (older wa_ids come without it).
export function normalizePhoneBR(input: string): string[] {
  let digits = (input ?? '').replace(/\D/g, '');
  if (digits.startsWith('55') && digits.length >= 12) digits = digits.slice(2);
  if (digits.length < 8) return digits ? [digits] : [];

  const national = new Set([digits]);
  if (digits.length === 11 && digits[2] === '9') {
    national.add(digits.slice(0, 2) + digits.slice(3));
  } else if (digits.length === 10) {
    national.add(digits.slice(0, 2) + '9' + digits.slice(2));
  }
  return [...national, ...[...national].map((n) => `55${n}`)];
}

// Number to send to: the stored waId, else the stored phone with the 55 country code.
export function toWaId(client: { waId?: string | null; phone: string }) {
  if (client.waId) return client.waId;
  const digits = client.phone.replace(/\D/g, '');
  return digits.startsWith('55') && [12, 13].includes(digits.length)
    ? digits
    : `55${digits}`;
}

// Brazilian area codes (DDD) in use.
export const DDD = new Set(
  '11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99'.split(
    ' ',
  ),
);

/** BR mobile as 11 national digits (DDD + 9 + 8), with or without +55; null when not a valid mobile. */
export function mobileBR(input: string): string | null {
  let d = (input ?? '').replace(/\D/g, '');
  if (d.length === 13 && d.startsWith('55')) d = d.slice(2);
  return d.length === 11 && DDD.has(d.slice(0, 2)) && d[2] === '9' ? d : null;
}
