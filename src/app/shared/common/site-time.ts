/**
 * Sri Lanka time, whatever zone the browser is in.
 *
 * Bookings are made for a house in Sri Lanka, so "09:00" means nine in the
 * morning in Colombo - for the tenant there, the tradesperson there, and the
 * manager reading it from Melbourne. Formatting with the browser's own zone
 * (what `new Date(...).getHours()` does) showed that manager a different hour
 * from everybody else, and a time typed in Melbourne was booked for the
 * middle of the night in Colombo.
 *
 * Asia/Colombo is a fixed UTC+05:30 with no daylight saving, which is why this
 * is plain arithmetic rather than a time zone library: shift the instant by the
 * offset and read it with the UTC getters. The server converts the weekly
 * working hours with the same fixed offset, so the two sides cannot disagree.
 *
 * Every value that travels is a UTC instant ("2026-10-12T03:30:00.000Z"); the
 * local date ("2026-10-12") and time ("09:00") only ever exist on screen.
 */

export const SITE_TIME_ZONE = 'Asia/Colombo';

/** UTC+05:30, in minutes. */
export const SITE_OFFSET_MINUTES = 330;

const OFFSET_MS = SITE_OFFSET_MINUTES * 60_000;
const DAY_MS = 86_400_000;

/** The interface languages, as locales that know Sri Lanka's names for things. */
const LOCALES: Record<string, string> = {
  en: 'en-GB',
  si: 'si-LK',
  ta: 'ta-LK',
  ru: 'ru-RU',
  zh: 'zh-CN'
};

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** A Date whose UTC fields read as the wall clock in Colombo. Never sent anywhere. */
function shifted(instant: string | Date | null | undefined): Date | null {
  if (instant === null || instant === undefined || instant === '') {
    return null;
  }

  const at = instant instanceof Date ? instant : new Date(instant);

  return Number.isNaN(at.getTime()) ? null : new Date(at.getTime() + OFFSET_MS);
}

/** The Colombo calendar day of an instant, as yyyy-MM-dd. '' for nothing. */
export function siteDate(instant: string | Date | null | undefined): string {
  const local = shifted(instant);

  return local
    ? `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`
    : '';
}

/** The Colombo wall-clock time of an instant, as HH:mm. '' for nothing. */
export function siteTime(instant: string | Date | null | undefined): string {
  const local = shifted(instant);

  return local ? `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}` : '';
}

/** Today in Colombo, as yyyy-MM-dd - which is not always today in the browser. */
export function siteToday(): string {
  return siteDate(new Date());
}

/**
 * The UTC instant for a Colombo date and time, as an ISO string.
 *
 * `siteInstant('2026-10-12', '09:00')` is "2026-10-12T03:30:00.000Z" in every
 * browser. Null for anything that is not a real date and time, so a half-filled
 * form cannot quietly send midnight.
 */
export function siteInstant(date: string, time: string): string | null {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || '').trim());
  const clock = /^(\d{1,2}):(\d{2})$/.exec(String(time || '').trim());

  if (!day || !clock) {
    return null;
  }

  const ms = Date.UTC(+day[1], +day[2] - 1, +day[3], +clock[1], +clock[2]) - OFFSET_MS;

  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/** A yyyy-MM-dd day moved by whole days. Calendar arithmetic, no zone involved. */
export function addDays(date: string, days: number): string {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || '').trim());

  if (!day) {
    return '';
  }

  const moved = new Date(Date.UTC(+day[1], +day[2] - 1, +day[3]) + days * DAY_MS);

  return `${moved.getUTCFullYear()}-${pad(moved.getUTCMonth() + 1)}-${pad(moved.getUTCDate())}`;
}

/** 0 = Sunday .. 6 = Saturday, for a yyyy-MM-dd day. The server counts the same way. */
export function weekdayOf(date: string): number {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || '').trim());

  return day ? new Date(Date.UTC(+day[1], +day[2] - 1, +day[3])).getUTCDay() : 0;
}

/** "09:00" as minutes since midnight, or NaN. */
export function minutesOf(time: string): number {
  const clock = /^(\d{1,2}):(\d{2})$/.exec(String(time || '').trim());

  return clock ? +clock[1] * 60 + +clock[2] : NaN;
}

/** Minutes since midnight as "09:00". 1440 reads as "24:00", the end of a day. */
export function clockOf(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** Every half hour from `from` to `to` minutes, inclusive, as "HH:mm". */
export function halfHours(from = 0, to = 23 * 60 + 30): string[] {
  const times: string[] = [];

  for (let minute = from; minute <= to; minute += 30) {
    times.push(clockOf(minute));
  }

  return times;
}

/** The locale for an interface language code; English for anything unknown. */
export function siteLocale(language: string | null | undefined): string {
  return LOCALES[String(language || '').toLowerCase().slice(0, 2)] ?? 'en-GB';
}

/**
 * A day in words - "Mon 12 Oct" - in the reader's language.
 *
 * Takes a yyyy-MM-dd day (already Colombo's) or an instant (converted first).
 * Formatted in UTC on purpose: the value has been shifted to Colombo's wall
 * clock already, and letting Intl apply the browser's zone again would move it.
 */
export function formatSiteDay(
  value: string | Date | null | undefined,
  language = 'en',
  options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }
): string {
  const raw = value instanceof Date ? value : String(value ?? '');
  const date = typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : siteDate(raw);

  if (!date) {
    return '';
  }

  const [y, m, d] = date.split('-').map(Number);

  try {
    return new Intl.DateTimeFormat(siteLocale(language), { ...options, timeZone: 'UTC' })
      .format(new Date(Date.UTC(y, m - 1, d)));
  } catch {
    return date;
  }
}

/** An instant as "Mon 12 Oct 2026, 09:00" in Colombo. '' for nothing. */
export function formatSiteDateTime(instant: string | Date | null | undefined, language = 'en'): string {
  const time = siteTime(instant);

  if (!time) {
    return '';
  }

  const day = formatSiteDay(siteDate(instant), language, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  return `${day}, ${time}`;
}

/**
 * A start and end as "Mon 12 Oct 2026, 09:00 - 10:00", or with the end's day
 * as well when the two are on different days.
 */
export function formatSiteRange(
  start: string | Date | null | undefined,
  end: string | Date | null | undefined,
  language = 'en'
): string {
  const from = formatSiteDateTime(start, language);

  if (!from) {
    return '';
  }

  if (!siteTime(end)) {
    return from;
  }

  return siteDate(start) === siteDate(end)
    ? `${from} - ${siteTime(end)}`
    : `${from} - ${formatSiteDateTime(end, language)}`;
}
