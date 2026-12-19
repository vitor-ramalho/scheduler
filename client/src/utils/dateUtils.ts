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
