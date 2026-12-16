/**
 * Dates and numbers always go through Intl with a fixed university time zone,
 * so the server and the browser render the same text.
 */
export const UNIVERSITY_TIME_ZONE = "Africa/Cairo";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: UNIVERSITY_TIME_ZONE,
});
const shortDateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: UNIVERSITY_TIME_ZONE,
});
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: UNIVERSITY_TIME_ZONE,
});
const dayFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: UNIVERSITY_TIME_ZONE,
});
const numberFormat = new Intl.NumberFormat("en-GB");

export const formatDate = (iso: string) => dateFormat.format(new Date(iso));
export const formatShortDate = (iso: string) => shortDateFormat.format(new Date(iso));
export const formatTime = (iso: string) => timeFormat.format(new Date(iso));
export const formatDay = (iso: string) => dayFormat.format(new Date(iso));
export const formatNumber = (n: number) => numberFormat.format(n);

const calendarDayFormat = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: UNIVERSITY_TIME_ZONE,
});

/** Days since 1970 of the calendar date an instant falls on, in the university's time zone. */
function calendarDay(iso: string): number {
  const [y, m, d] = calendarDayFormat.format(new Date(iso)).split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!) / 86_400_000;
}

/** "Today", "Yesterday", "3 days ago": calendar days in the university's time zone. */
export function formatAge(iso: string, now: string): string {
  const days = calendarDay(now) - calendarDay(iso);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}
