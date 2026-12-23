// Pure helpers for the commission screens: periods (clinic calendar dates), money, CSV.

export type PeriodKind = "week" | "fortnight" | "month" | "custom";
export interface Period { kind: PeriodKind; from: string; to: string }

const TZ = "America/Sao_Paulo";
const parse = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const fmt = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (ymd: string, n: number) => fmt(new Date(parse(ymd).getTime() + n * 86_400_000));

/** Today's calendar date in the clinic time zone. */
export const todayYmd = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: TZ });

/** Week Mon–Sun, fortnight 1–15 / 16–end, calendar month — all containing `anchor`. */
export function periodOf(kind: Exclude<PeriodKind, "custom">, anchor: string): Period {
  const d = parse(anchor);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  const ymd = (yy: number, mm: number, dd: number) => fmt(new Date(Date.UTC(yy, mm, dd)));
  if (kind === "week") {
    const from = addDays(anchor, -((d.getUTCDay() + 6) % 7));
    return { kind, from, to: addDays(from, 6) };
  }
  if (kind === "fortnight") {
    return day <= 15 ? { kind, from: ymd(y, m, 1), to: ymd(y, m, 15) } : { kind, from: ymd(y, m, 16), to: ymd(y, m + 1, 0) };
  }
  return { kind, from: ymd(y, m, 1), to: ymd(y, m + 1, 0) };
}

/** Previous/next period of the same kind; custom ranges move by their own length. */
export function shiftPeriod(p: Period, dir: -1 | 1): Period {
  if (p.kind === "custom") {
    const len = Math.round((parse(p.to).getTime() - parse(p.from).getTime()) / 86_400_000) + 1;
    return { kind: "custom", from: addDays(p.from, dir * len), to: addDays(p.to, dir * len) };
  }
  return periodOf(p.kind, dir === 1 ? addDays(p.to, 1) : addDays(p.from, -1));
}

/** "dd/mm/aaaa" for a calendar date, no time-zone shift. */
export const fmtYmd = (ymd: string) => ymd.slice(0, 10).split("-").reverse().join("/");

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const fmtMoney = (cents: number) => brl.format(cents / 100);
export const fmtPercent = (p: number) => `${p.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

/** "12,50" / "12.5" / "1.234,56" → cents; null when not a positive amount with ≤ 2 decimals. */
export function parseMoney(input: string): number | null {
  const s = input.trim().replace(/^R\$\s*/, "");
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(s)) return null;
  const normalized = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const cents = Math.round(Number(normalized) * 100);
  return cents > 0 ? cents : null;
}

/** "40" / "33,33" → 33.33; null outside 0–100 or with more than 2 decimals. */
export function parsePercent(input: string): number | null {
  const s = input.trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n <= 100 ? n : null;
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvMoney = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

export interface CsvEntry {
  occurredAt: string; kind: string; serviceName: string | null; clientName: string | null;
  baseCents: number; percent: number; amountCents: number; status: string; reason: string | null;
}

/** Semicolon-separated (pt-BR spreadsheets), one row per entry plus a total row per professional and overall. */
export function buildCsv(
  rows: { professionalName: string; entries: CsvEntry[] }[],
  labels: { header: string[]; total: string; kind: (k: string) => string; status: (s: string) => string; date: (iso: string) => string },
) {
  const lines = [labels.header.map(csvCell).join(";")];
  let grand = 0;
  for (const p of rows) {
    let sum = 0;
    for (const e of p.entries) {
      sum += e.amountCents;
      lines.push([
        labels.date(e.occurredAt), p.professionalName, labels.kind(e.kind), e.serviceName ?? "", e.clientName ?? "",
        csvMoney(e.baseCents), String(e.percent).replace(".", ","), csvMoney(e.amountCents), labels.status(e.status), e.reason ?? "",
      ].map(csvCell).join(";"));
    }
    grand += sum;
    lines.push([labels.total, p.professionalName, "", "", "", "", "", csvMoney(sum), "", ""].map(csvCell).join(";"));
  }
  lines.push([labels.total, "", "", "", "", "", "", csvMoney(grand), "", ""].map(csvCell).join(";"));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export interface PerformanceCsvRow {
  professionalName: string;
  appointments: { startDate: string; status: string; serviceName: string | null; clientName: string | null; priceCents: number | null }[];
  totals: { realizados: number; faltas: number; cancelados: number; revenueCents: number };
}

/** One line per appointment, then a per-professional total line and an overall one. Unpriced → empty price. */
export function buildPerformanceCsv(
  rows: PerformanceCsvRow[],
  grand: PerformanceCsvRow["totals"],
  labels: { header: string[]; total: string; status: (s: string) => string; date: (iso: string) => string; counts: (t: PerformanceCsvRow["totals"]) => string },
) {
  const lines = [labels.header.map(csvCell).join(";")];
  for (const p of rows) {
    for (const a of p.appointments) {
      lines.push([
        labels.date(a.startDate), p.professionalName, a.serviceName ?? "", a.clientName ?? "", labels.status(a.status),
        a.status === "realizado" && a.priceCents !== null ? csvMoney(a.priceCents) : "",
      ].map(csvCell).join(";"));
    }
    lines.push([labels.total, p.professionalName, "", "", labels.counts(p.totals), csvMoney(p.totals.revenueCents)].map(csvCell).join(";"));
  }
  lines.push([labels.total, "", "", "", labels.counts(grand), csvMoney(grand.revenueCents)].map(csvCell).join(";"));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function downloadFile(name: string, content: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
