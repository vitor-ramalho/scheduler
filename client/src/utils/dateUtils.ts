export const getDaysInMonth = (year: number, month: number) => {
  return new Date(year, month + 1, 0).getDate();
};

export const getFirstDayOfMonth = (year: number, month: number) => {
  return new Date(year, month, 1).getDay();
};

export const pad2 = (n: number) => String(n).padStart(2, "0");

/** 24h "HH:MM", independent of locale (never AM/PM). */
export const fmtTime = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

export const isSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export const addDays = (d: Date, n: number) => {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
};

/** Monday of the week containing d, at 00:00. */
export const startOfWeek = (d: Date) => {
  const r = addDays(d, -((d.getDay() + 6) % 7));
  r.setHours(0, 0, 0, 0);
  return r;
};

/** Value for <input type="datetime-local"> (local time, no zone). */
export const toLocalInput = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${fmtTime(d)}`;

/** "30 min", "1 h", "1 h 30 min" (same in pt-BR and en-US). */
export const fmtDuration = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(" ") || "0 min";
};

/** Locale date + 24h time of an ISO instant, for "em {date} às {time}" sentences. */
export const fmtDateTime = (iso: string, locale: string) => {
  const d = new Date(iso);
  return { date: d.toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric" }), time: fmtTime(d) };
};

/** "20/12 09:00" in the locale's day/month order. */
export const fmtDayMonthTime = (iso: string, locale: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString(locale, { day: "2-digit", month: "2-digit" })} ${fmtTime(d)}`;
};

/** "+55 11 91234-5678" for a WhatsApp id (digits with country code); anything else gets a plain "+". */
export const fmtWaId = (waId: string) => {
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(waId);
  return m ? `+55 ${m[1]} ${m[2]}-${m[3]}` : `+${waId}`;
};
