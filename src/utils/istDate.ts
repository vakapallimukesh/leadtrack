/**
 * IST (Asia/Kolkata, UTC+05:30) date utilities for monthly reporting.
 * India does not observe Daylight Saving Time, so the offset is fixed at +330 minutes.
 */

const IST_OFFSET_MS = 330 * 60 * 1000;

export const IST_TIMEZONE = 'Asia/Kolkata';

/**
 * Returns the current month key in IST as "YYYY-MM".
 */
export function getCurrentIstMonthKey(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
  });
  const parts = formatter.formatToParts(new Date());
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

/**
 * Converts a month key "YYYY-MM" into the first day date string "YYYY-MM-01".
 */
export function monthKeyToDbDate(monthKey: string): string {
  return `${monthKey}-01`;
}

/**
 * Given a month key "YYYY-MM" in IST, returns inclusive start UTC ISO and
 * exclusive end UTC ISO timestamps for precise Supabase timestamp filtering.
 */
export function getIstMonthUtcBounds(monthKey: string): {
  readonly startIso: string;
  readonly endIso: string;
} {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr); // 1..12

  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return getIstMonthUtcBounds(getCurrentIstMonthKey());
  }

  // 00:00:00 IST on the 1st of the month converted to UTC epoch ms
  const startUtcMs = Date.UTC(year, month - 1, 1, 0, 0, 0) - IST_OFFSET_MS;
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const endUtcMs = Date.UTC(nextYear, nextMonth - 1, 1, 0, 0, 0) - IST_OFFSET_MS;

  return {
    startIso: new Date(startUtcMs).toISOString(),
    endIso: new Date(endUtcMs).toISOString(),
  };
}

/**
 * Formats a "YYYY-MM" key as a readable label such as "December 2026".
 */
export function formatIstMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return monthKey;

  const date = new Date(Date.UTC(year, month - 1, 15));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    month: 'long',
    year: 'numeric',
  }).format(date);
}

/**
 * Formats an ISO timestamp into a readable IST date & time string.
 */
export function formatIstDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(parsed));
}

/**
 * Formats a numeric currency value in INR (₹) without decimals for compact KPIs.
 */
export function formatInrCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

/**
 * Converts a datetime-local input value (treated as IST) to UTC ISO string.
 */
export function istLocalInputToUtcIso(value: string): string | null {
  if (!value.trim()) return null;
  // Append explicit +05:30 offset if not already present.
  const hasOffset = /[zZ]$|[+-]\d{2}:\d{2}$/.test(value);
  const normalized = hasOffset ? value : `${value}:00+05:30`;
  const parsed = Date.parse(normalized);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

/**
 * Converts a UTC ISO string into a "YYYY-MM-DDTHH:mm" value in IST for <input type="datetime-local">.
 */
export function utcIsoToIstLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return '';

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(new Date(parsed));
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  const hh = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const safeHour = hh === '24' ? '00' : hh;
  return `${y}-${m}-${d}T${safeHour}:${mm}`;
}

/**
 * Returns the last N months (including current IST month) for dropdown selectors.
 */
export function getRecentIstMonthOptions(count = 12): readonly { value: string; label: string }[] {
  const current = getCurrentIstMonthKey();
  const [yearStr, monthStr] = current.split('-');
  let year = Number(yearStr);
  let month = Number(monthStr);

  const options: { value: string; label: string }[] = [];
  for (let i = 0; i < count; i += 1) {
    const value = `${year}-${String(month).padStart(2, '0')}`;
    options.push({ value, label: formatIstMonthLabel(value) });
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
  }
  return options;
}

export const STALE_LEAD_DAYS = 14;
const STALE_LEAD_MS = STALE_LEAD_DAYS * 24 * 60 * 60 * 1000;

/**
 * A lead is stale if it is OPEN and has had no stage change, note, visit, or
 * follow-up update for at least 14 days. WON and LOST leads are never stale.
 */
export function isLeadStale(
  stageClassification: 'OPEN' | 'WON' | 'LOST' | string,
  lastActivityAt: string | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (stageClassification !== 'OPEN') return false;
  if (!lastActivityAt) return false;
  const ts = Date.parse(lastActivityAt);
  if (Number.isNaN(ts)) return false;
  return nowMs - ts >= STALE_LEAD_MS;
}

/**
 * Returns the IST date key ("YYYY-MM-DD") for any ISO timestamp.
 */
export function getIstDateKeyFromIso(iso: string | null | undefined): string {
  if (!iso) return '';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return '';
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(new Date(parsed));
  const y = parts.find((p) => p.type === 'year')?.value ?? '';
  const m = parts.find((p) => p.type === 'month')?.value ?? '';
  const d = parts.find((p) => p.type === 'day')?.value ?? '';
  return y && m && d ? `${y}-${m}-${d}` : '';
}

/**
 * Returns the IST month key ("YYYY-MM") for any ISO timestamp.
 */
export function getIstMonthKeyFromIso(iso: string | null | undefined): string {
  const dateKey = getIstDateKeyFromIso(iso);
  return dateKey ? dateKey.slice(0, 7) : '';
}

/**
 * Returns the current date key in IST as "YYYY-MM-DD".
 */
export function getCurrentIstDateKey(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

/**
 * Formats a YYYY-MM-DD date string (or ISO timestamp) into a readable IST date.
 */
export function formatIstDate(value: string | null | undefined): string {
  if (!value) return '—';
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T12:00:00+05:30`
    : value;
  const parsed = Date.parse(normalized);
  if (Number.isNaN(parsed)) return value;

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(parsed));
}

/**
 * Formats a 24-hour "HH:mm" or "HH:mm:ss" time string into 12-hour AM/PM format.
 */
export function formatTime12h(value: string | null | undefined): string {
  if (!value) return '—';
  const [hStr, mStr] = value.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return value;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Combines a YYYY-MM-DD date and HH:mm time treated as IST (+05:30) into a UTC ISO string.
 */
export function combineIstDateTimeToUtcIso(dateStr: string, timeStr: string): string | null {
  const cleanDate = dateStr.trim();
  const cleanTime = timeStr.trim().slice(0, 5);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) || !/^\d{2}:\d{2}$/.test(cleanTime)) {
    return null;
  }
  const parsed = Date.parse(`${cleanDate}T${cleanTime}:00+05:30`);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

/**
 * Classifies a pending follow-up into 'overdue' | 'today' | 'upcoming' using Asia/Kolkata time.
 */
export function getFollowUpBucket(
  followUpDate: string,
  followUpTime: string
): 'overdue' | 'today' | 'upcoming' {
  const todayKey = getCurrentIstDateKey();
  if (followUpDate < todayKey) return 'overdue';
  if (followUpDate > todayKey) return 'upcoming';

  const targetIso = combineIstDateTimeToUtcIso(followUpDate, followUpTime);
  if (!targetIso) return 'today';
  return Date.parse(targetIso) < Date.now() ? 'overdue' : 'today';
}
