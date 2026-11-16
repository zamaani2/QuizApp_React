import { describe, it, expect } from 'vitest';
import {
  formatStudentDate,
  getClosingRelativeHint,
  getOpeningRelativeHint,
  formatClosingInfo,
} from './studentDate';

describe('studentDate utility', () => {
  const baseTime = new Date('2026-11-16T12:00:00Z').getTime();

  it('formats weekday, date, and time', () => {
    const formatted = formatStudentDate('2026-11-16T14:30:00Z', 'UTC');
    expect(formatted).toContain('Mon');
    expect(formatted).toContain('Nov');
    expect(formatted).toContain('16');
    expect(formatted).toContain('2:30');
  });

  it('returns "closes in 2 h" for closing time 2 hours ahead', () => {
    const twoHoursLater = new Date(baseTime + 2 * 3600 * 1000).toISOString();
    const hint = getClosingRelativeHint(twoHoursLater, baseTime);
    expect(hint).toBe('closes in 2 h');
  });

  it('returns "closes in <1 h" for closing time within 30 minutes', () => {
    const soon = new Date(baseTime + 20 * 60 * 1000).toISOString();
    const hint = getClosingRelativeHint(soon, baseTime);
    expect(hint).toBe('closes in <1 h');
  });

  it('returns null for closing time more than 48 hours ahead', () => {
    const threeDaysLater = new Date(baseTime + 72 * 3600 * 1000).toISOString();
    const hint = getClosingRelativeHint(threeDaysLater, baseTime);
    expect(hint).toBeNull();
  });

  it('returns "Closed" for past date', () => {
    const past = new Date(baseTime - 3600 * 1000).toISOString();
    const hint = getClosingRelativeHint(past, baseTime);
    expect(hint).toBe('Closed');
  });

  it('returns "opens in 2 h" for upcoming quiz opening in 2 hours', () => {
    const twoHoursLater = new Date(baseTime + 2 * 3600 * 1000).toISOString();
    const hint = getOpeningRelativeHint(twoHoursLater, baseTime);
    expect(hint).toBe('opens in 2 h');
  });

  it('produces combined fullDisplay with relative hint', () => {
    const closingTime = new Date(baseTime + 2 * 3600 * 1000).toISOString();
    const info = formatClosingInfo(closingTime, 'UTC', baseTime);
    expect(info.relativeHint).toBe('closes in 2 h');
    expect(info.fullDisplay).toContain('(closes in 2 h)');
  });
});
