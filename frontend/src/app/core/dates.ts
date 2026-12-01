/** Local-time date helpers using 'YYYY-MM-DD' strings (no timezone shifting). */
export function toIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function fromIso(s: string): Date {
  const [y, m, d] = s.substring(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: string, n: number): string {
  const d = fromIso(iso);
  d.setDate(d.getDate() + n);
  return toIso(d);
}

export function addMonths(iso: string, n: number): string {
  const d = fromIso(iso);
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  return toIso(d);
}

/** Sunday of the week containing the date. */
export function startOfWeek(iso: string): string {
  const d = fromIso(iso);
  d.setDate(d.getDate() - d.getDay());
  return toIso(d);
}

export function startOfMonth(iso: string): string {
  const d = fromIso(iso);
  d.setDate(1);
  return toIso(d);
}

export function endOfMonth(iso: string): string {
  const d = fromIso(iso);
  return toIso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

export function todayIso(): string {
  return toIso(new Date());
}
