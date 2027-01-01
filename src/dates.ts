/** Dates the way a record writes them: a year, a month, a day, or a moment with its time zone. */

const SHAPE =
  /^(\d{4})(?:-(\d\d)(?:-(\d\d)(?:T(\d\d):(\d\d)(?::\d\d)?(?:\.\d{1,9})?(Z|[+-]\d\d:\d\d))?)?)?$/;
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

interface Parts {
  readonly year: number;
  readonly month: number | null;
  readonly day: number | null;
  readonly time: { readonly hour: number; readonly minute: number; readonly zone: string } | null;
}

function parts(text: string): Parts | null {
  const m = SHAPE.exec(text);
  if (!m) return null;
  const year = Number(m[1]),
    month = m[2] ? Number(m[2]) : null,
    day = m[3] ? Number(m[3]) : null;
  if (month !== null && (month < 1 || month > 12)) return null;
  // February 31 rolls over into March, so the day that comes back is another one.
  if (month !== null && day !== null) {
    const real = new Date(Date.UTC(year, month - 1, day));
    if (real.getUTCDate() !== day || real.getUTCMonth() !== month - 1) return null;
  }
  if (!m[4]) return { year, month, day, time: null };
  const hour = Number(m[4]),
    minute = Number(m[5]);
  if (hour > 23 || minute > 59) return null;
  return { year, month, day, time: { hour, minute, zone: m[6] ?? 'Z' } };
}

export interface Span {
  readonly from: number;
  readonly to: number;
}

/** The first and the last moment a date can mean. “2026-12” is a whole month, so it’s neither before nor after a day in it. */
export function span(text: string | null): Span | null {
  const p = text === null ? null : parts(text);
  if (!p || text === null) return null;
  if (p.time) {
    const at = Date.parse(text);
    return Number.isNaN(at) ? null : { from: at, to: at };
  }
  const from = Date.UTC(p.year, (p.month ?? 1) - 1, p.day ?? 1);
  const next =
    p.day !== null
      ? Date.UTC(p.year, (p.month ?? 1) - 1, p.day + 1)
      : p.month !== null
        ? Date.UTC(p.year, p.month, 1)
        : Date.UTC(p.year + 1, 0, 1);
  return { from, to: next - 1 };
}

/** The time stays as it was written where it was measured. Moving it to the reader’s time zone could change the day. */
export function when(text: string | null): string | null {
  const p = text === null ? null : parts(text);
  if (!p) return null;
  const month = p.month === null ? '' : (MONTHS[p.month - 1] ?? '');
  if (p.month === null) return String(p.year);
  if (p.day === null) return `${month} ${p.year}`;
  const day = `${month} ${p.day}, ${p.year}`;
  if (!p.time) return day;
  const { hour, minute, zone } = p.time,
    utc = zone === 'Z' || zone === '+00:00' || zone === '-00:00';
  const clock = `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
  return `${day}, ${clock}${utc ? ' UTC' : ''}`;
}

/** Full years on the given day. Only for a full birth date: a birth year alone could be off by one. */
export function age(born: string | null, today: Date): number | null {
  const p = born === null ? null : parts(born);
  if (!p || p.month === null || p.day === null) return null;
  const had =
    today.getMonth() + 1 > p.month ||
    (today.getMonth() + 1 === p.month && today.getDate() >= p.day);
  const years = today.getFullYear() - p.year - (had ? 0 : 1);
  return years >= 0 ? years : null;
}

/** The reader’s own clock, for a moment within the hour. */
export const clock = (at: number) =>
  new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** With the day, because a tab can stay open overnight. */
export const moment = (at: number) =>
  new Date(at).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
