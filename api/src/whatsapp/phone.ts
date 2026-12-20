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
