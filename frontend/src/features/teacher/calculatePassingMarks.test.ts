import { describe, it, expect } from 'vitest';
import { calculatePassingMarks } from './QuizSettings';

describe('calculatePassingMarks', () => {
  it('correctly rounds 50% of 25 to 13 (ceiling, not banker\'s rounding)', () => {
    expect(calculatePassingMarks(25, 50)).toBe(13);
  });

  it('correctly rounds 70% of 10 to 7 without floating-point error', () => {
    expect(calculatePassingMarks(10, 70)).toBe(7);
  });

  it('correctly rounds 33% of 3 to 1', () => {
    expect(calculatePassingMarks(3, 33)).toBe(1);
  });

  it('returns 0 for 0% pass percentage', () => {
    expect(calculatePassingMarks(25, 0)).toBe(0);
  });

  it('returns total marks for 100% pass percentage', () => {
    expect(calculatePassingMarks(25, 100)).toBe(25);
  });

  it('handles zero or negative total marks', () => {
    expect(calculatePassingMarks(0, 50)).toBe(0);
    expect(calculatePassingMarks(-10, 50)).toBe(0);
  });

  it('handles negative pass percentage', () => {
    expect(calculatePassingMarks(25, -10)).toBe(0);
  });

  it('caps at total marks when pass percentage exceeds 100%', () => {
    expect(calculatePassingMarks(25, 120)).toBe(25);
  });
});
