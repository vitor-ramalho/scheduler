// Pure helpers of the public booking page (no aliases: imported by Playwright unit specs too).

/** "(11) 98765-4321" as the user types; keeps at most 11 digits. */
export function maskPhoneBR(input: string): string {
  const d = input.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

// Same rule as the API (whatsapp/phone.ts mobileBR): valid DDD + 9 + 8 digits.
const DDD = new Set(
  "11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99".split(" "),
);
export function isMobileBR(input: string): boolean {
  const d = input.replace(/\D/g, "");
  return d.length === 11 && DDD.has(d.slice(0, 2)) && d[2] === "9";
}

export const formatBRL = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Price in reais (API) → "R$ 50,00". */
export const formatPrice = (reais: number) => formatBRL(Math.round(reais * 100));

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const HEX = /^#[0-9a-fA-F]{6}$/;
export const DEFAULT_BRAND = "#0F766E";

/** Brand colour + the text colour (black or white) that reads on it with the best contrast. */
export function brandColors(color: string | null | undefined) {
  const bg = color && HEX.test(color) ? color : DEFAULT_BRAND;
  const fg = contrastRatio(bg, "#FFFFFF") >= contrastRatio(bg, "#000000") ? "#FFFFFF" : "#000000";
  return { bg, fg };
}

/** Wall-clock parts of an instant in the business's time zone (the visitor's zone is irrelevant). */
export function zonedTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}
export function zonedDay(isoOrDate: string, timeZone: string, opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" }) {
  // a bare YYYY-MM-DD is a calendar date: render it at noon UTC so no zone shifts the day
  const d = /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate) ? new Date(`${isoOrDate}T12:00:00Z`) : new Date(isoOrDate);
  return new Intl.DateTimeFormat("pt-BR", { timeZone: /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate) ? "UTC" : timeZone, ...opts }).format(d);
}
/** Local calendar date (YYYY-MM-DD) of an instant in `timeZone`. */
export function zonedDate(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
