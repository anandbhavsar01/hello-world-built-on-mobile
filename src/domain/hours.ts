import type { OpeningHours, Restaurant } from './types';

export interface OpenStatus {
  open: boolean;
  /** Nobody lists the hours, so `open` is only a guess of false. */
  unknown?: true;
  /** When the current opening ends. Absent if closed, or if it never closes. */
  closesAt?: Date;
  /** When it next opens. Absent if open, or if it has no hours in the coming week. */
  opensAt?: Date;
}

interface Interval {
  start: Date;
  end: Date;
}

function at(day: Date, offset: number, time: string): Date {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset, h, m);
}

/** Opening intervals from yesterday to a week ahead, with back-to-back ones joined. */
function intervals(hours: OpeningHours[][], now: Date): Interval[] {
  const all: Interval[] = [];
  for (let offset = -1; offset <= 8; offset++) {
    const weekday = at(now, offset, '00:00').getDay();
    for (const [open, close] of hours[weekday] ?? []) {
      all.push({ start: at(now, offset, open), end: at(now, close <= open ? offset + 1 : offset, close) });
    }
  }
  all.sort((a, b) => +a.start - +b.start);
  const joined: Interval[] = [];
  for (const next of all) {
    const last = joined.at(-1);
    if (last && next.start <= last.end) last.end = next.end > last.end ? next.end : last.end;
    else joined.push({ ...next });
  }
  return joined;
}

/** The clock time where the restaurant is, as a local Date. */
export function timeAt(r: Pick<Restaurant, 'utcOffsetMinutes'>, now: Date): Date {
  return r.utcOffsetMinutes === undefined ? now : new Date(+now + (r.utcOffsetMinutes + now.getTimezoneOffset()) * 60_000);
}

export function restaurantStatus(r: Restaurant, now: Date): OpenStatus {
  return r.hours ? openStatus(r.hours, timeAt(r, now)) : { open: false, unknown: true };
}

export function openStatus(hours: OpeningHours[][], now: Date): OpenStatus {
  const upcoming = intervals(hours, now).find((i) => i.end > now);
  if (!upcoming) return { open: false };
  if (upcoming.start > now) return { open: false, opensAt: upcoming.start };
  const neverCloses = upcoming.end >= at(now, 8, '00:00');
  return neverCloses ? { open: true } : { open: true, closesAt: upcoming.end };
}

const SLOT = 15 * 60_000;
const PREP = 30 * 60_000;

/** Quarter-hour times an order could be ready, within the current or next opening. */
export function readyTimes(hours: OpeningHours[][], now: Date, limit = 24): Date[] {
  const usable = intervals(hours, now).find((i) => +i.end >= Math.max(+i.start, +now) + PREP);
  if (!usable) return [];
  const times: Date[] = [];
  let t = Math.ceil((Math.max(+usable.start, +now) + PREP) / SLOT) * SLOT;
  while (t <= +usable.end && times.length < limit) {
    times.push(new Date(t));
    t += SLOT;
  }
  return times;
}
