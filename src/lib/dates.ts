export const pad2 = (n: number) => String(n).padStart(2, '0');

export const toISO = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export const todayISO = () => toISO(new Date());

export function daysInMonth(y: number, m: number): number {
  return new Date(y, m + 1, 0).getDate();
}

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function monthLabel(y: number, m: number): string {
  return `${MONTHS[m]} ${y}`;
}

/** Weeks (Sun-Sat) of a month; cells outside the month are null. */
export function monthWeeks(y: number, m: number): (string | null)[][] {
  const startDow = new Date(y, m, 1).getDay();
  const dim = daysInMonth(y, m);
  const cells: (string | null)[] = [];
  for (let i = 0; i < startDow; i++) cells.push(null);
  for (let d = 1; d <= dim; d++) cells.push(`${y}-${pad2(m + 1)}-${pad2(d)}`);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function shiftDay(iso: string, delta: number): string {
  const [y, mo, d] = iso.split('-').map(Number);
  return toISO(new Date(y, mo - 1, d + delta));
}

export function shiftMonth(y: number, m: number, delta: number): { y: number; m: number } {
  const d = new Date(y, m + delta, 1);
  return { y: d.getFullYear(), m: d.getMonth() };
}

export function fmtDateLong(iso: string): string {
  const [y, mo, d] = iso.split('-').map(Number);
  return new Date(y, mo - 1, d).toLocaleDateString('en-US', {
    weekday: 'long', month: 'short', day: 'numeric', year: 'numeric',
  });
}

export function fmtDateShort(iso: string): string {
  const [y, mo, d] = iso.split('-').map(Number);
  return new Date(y, mo - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function weekdayIdx(iso: string): number {
  const [y, mo, d] = iso.split('-').map(Number);
  return new Date(y, mo - 1, d).getDay();
}

export function isValidISO(s: string | undefined): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(s).getTime());
}

/** Monday of the week containing the given date (trading weeks run Mon–Sun). */
export function weekStartMonday(iso: string): string {
  const [y, mo, d] = iso.split('-').map(Number);
  const dt = new Date(y, mo - 1, d);
  const offset = (dt.getDay() + 6) % 7;
  return toISO(new Date(y, mo - 1, d - offset));
}

/** Monday of the week BEFORE the week containing the given date. */
export function prevWeekStart(iso: string): string {
  return shiftDay(weekStartMonday(iso), -7);
}

/** "Feb 2 – Feb 8, 2026" for a Monday week-start. */
export function weekRangeLabel(weekStart: string): string {
  const end = shiftDay(weekStart, 6);
  return `${fmtDateShort(weekStart)} – ${fmtDateShort(end)}, ${end.slice(0, 4)}`;
}
