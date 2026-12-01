import { addDays, addMonths, endOfMonth, fromIso, startOfMonth, startOfWeek, toIso, todayIso } from './dates';

describe('dates', () => {
  it('toIso and fromIso round-trip without timezone shifting', () => {
    expect(toIso(new Date(2026, 11, 1))).toBe('2026-12-01');
    expect(toIso(fromIso('2026-12-01'))).toBe('2026-12-01');
    expect(fromIso('2026-12-01T00:00:00').getDate()).toBe(1); // time part is ignored
  });

  it('pads single-digit months and days', () => {
    expect(toIso(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('addDays crosses month and year boundaries, forwards and backwards', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29'); // leap year
    expect(addDays('2026-12-01', 0)).toBe('2026-12-01');
  });

  it('addMonths moves to the first of the target month (avoids day overflow)', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-01');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-01');
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-01');
  });

  it('startOfWeek returns the Sunday of that week', () => {
    expect(startOfWeek('2026-12-01')).toBe('2026-11-29'); // Tuesday -> Sunday before
    expect(startOfWeek('2026-11-29')).toBe('2026-11-29'); // a Sunday stays put
    expect(startOfWeek('2026-12-05')).toBe('2026-11-29'); // Saturday
  });

  it('startOfMonth / endOfMonth, including February and leap years', () => {
    expect(startOfMonth('2026-12-17')).toBe('2026-12-01');
    expect(endOfMonth('2026-12-17')).toBe('2026-12-31');
    expect(endOfMonth('2026-02-10')).toBe('2026-02-28');
    expect(endOfMonth('2028-02-10')).toBe('2028-02-29');
    expect(endOfMonth('2026-04-01')).toBe('2026-04-30');
  });

  it('todayIso matches the local calendar date', () => {
    expect(todayIso()).toBe(toIso(new Date()));
  });
});
