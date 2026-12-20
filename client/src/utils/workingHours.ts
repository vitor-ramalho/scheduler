import type { WorkingRange } from "@/services/serviceService";

/** UI order of the week: Monday first (API weekday 0 = Sunday). */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
export const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

export const TIMES = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);

export type DayError = "order" | "overlap";

/** Mirrors the API rule: start < end per range, no overlap on the same weekday (touching is fine). "HH:mm" compares as text. */
export function dayError(ranges: { start: string; end: string }[]): DayError | undefined {
  if (ranges.some((r) => r.end <= r.start)) return "order";
  const sorted = [...ranges].sort((a, b) => a.start.localeCompare(b.start));
  return sorted.some((r, i) => i > 0 && r.start < sorted[i - 1].end) ? "overlap" : undefined;
}

export const hoursErrors = (hours: WorkingRange[]): Partial<Record<number, DayError>> =>
  Object.fromEntries(
    WEEK_ORDER.map((d) => [d, dayError(hours.filter((h) => h.weekday === d))] as const).filter(([, e]) => e),
  );
