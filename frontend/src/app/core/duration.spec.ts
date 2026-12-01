import { formatDuration, parseDuration } from './duration';

describe('parseDuration', () => {
  it.each([
    ['90', 90],           // bare number = minutes
    ['90m', 90],
    ['2h', 120],
    ['1h 30m', 90],
    ['1h30m', 90],        // no space
    ['1.5h', 90],
    ['1d', 480],          // a day is 8 hours
    ['1d 2h 15m', 615],
    ['1H 30M', 90],       // case-insensitive
    ['1 h', 60],
    ['0m', 0],
    ['  45m  ', 45],
  ])('parses %j as %i minutes', (input, minutes) => {
    expect(parseDuration(input)).toBe(minutes);
  });

  it.each([[''], ['   '], [null], [undefined]])('returns null for empty input %j', (input) => {
    expect(parseDuration(input as string | null | undefined)).toBeNull();
  });

  it.each([['abc'], ['1x'], ['h'], ['1h abc'], ['-5'], ['1h,30m'], ['1h 30']])('returns null for invalid input %j', (input) => {
    expect(parseDuration(input)).toBeNull();
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0m'],
    [null, '0m'],
    [undefined, '0m'],
    [1, '1m'],
    [59, '59m'],
    [60, '1h'],
    [90, '1h 30m'],
    [600, '10h'],
    [1500, '25h'], // days are never used when formatting
  ])('formats %j as %j', (minutes, text) => {
    expect(formatDuration(minutes as number | null | undefined)).toBe(text);
  });

  it('round-trips with parseDuration', () => {
    for (const minutes of [1, 15, 45, 60, 75, 120, 135, 480, 615]) {
      expect(parseDuration(formatDuration(minutes))).toBe(minutes);
    }
  });
});
