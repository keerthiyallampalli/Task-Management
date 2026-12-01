/** Parses "1h 30m", "90m", "2h", "1.5h", "1d" (8h) into minutes. Returns null if invalid or empty. */
export function parseDuration(input: string | null | undefined): number | null {
  const text = (input ?? '').trim().toLowerCase();
  if (!text) return null;
  if (/^\d+$/.test(text)) return parseInt(text, 10); // bare number = minutes

  const re = /(\d+(?:\.\d+)?)\s*([dhm])/g;
  let total = 0;
  let consumed = '';
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const n = parseFloat(m[1]);
    total += m[2] === 'd' ? n * 480 : m[2] === 'h' ? n * 60 : n;
    consumed += m[0];
  }
  if (!consumed || consumed.replace(/\s/g, '') !== text.replace(/\s/g, '')) return null;
  return Math.round(total);
}

/** Formats minutes as "1h 30m" (8h days are not used so totals stay unambiguous). */
export function formatDuration(minutes: number | null | undefined): string {
  if (!minutes) return '0m';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h}h` : '', m ? `${m}m` : ''].filter(Boolean).join(' ');
}
