/**
 * Shared date formatting utility for Student Portal.
 * Formats dates with weekday, date and time in the school's / user's time zone,
 * and relative hint 'closes in 2 h' (or 'opens in 2 h') under 48 hours.
 */

export interface ClosingDateInfo {
  formatted: string;
  relativeHint: string | null;
  fullDisplay: string;
}

export function formatStudentDate(
  dateInput: string | Date | null | undefined,
  timeZone?: string
): string {
  if (!dateInput) return '';
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(date.getTime())) return '';

  const options: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    ...(timeZone ? { timeZone } : {}),
  };

  return date.toLocaleString('en-US', options);
}

export function getClosingRelativeHint(
  dateInput: string | Date | null | undefined,
  nowMs: number = Date.now()
): string | null {
  if (!dateInput) return null;
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(date.getTime())) return null;

  const diffMs = date.getTime() - nowMs;
  if (diffMs <= 0) return 'Closed';

  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  if (diffHours <= 48) {
    if (diffHours < 1) return 'closes in <1 h';
    return `closes in ${diffHours} h`;
  }
  return null;
}

export function getOpeningRelativeHint(
  dateInput: string | Date | null | undefined,
  nowMs: number = Date.now()
): string | null {
  if (!dateInput) return null;
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(date.getTime())) return null;

  const diffMs = date.getTime() - nowMs;
  if (diffMs <= 0) return null;

  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  if (diffHours <= 48) {
    if (diffHours < 1) return 'opens in <1 h';
    return `opens in ${diffHours} h`;
  }
  return null;
}

export function formatClosingInfo(
  dateInput: string | Date | null | undefined,
  timeZone?: string,
  nowMs: number = Date.now()
): ClosingDateInfo {
  const formatted = formatStudentDate(dateInput, timeZone);
  const relativeHint = getClosingRelativeHint(dateInput, nowMs);
  const fullDisplay =
    relativeHint && relativeHint !== 'Closed'
      ? `${formatted} (${relativeHint})`
      : formatted;

  return {
    formatted,
    relativeHint,
    fullDisplay,
  };
}
