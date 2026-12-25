/** Where the app has launched. Add an entry to open a new region. */
export interface Region {
  name: string;
  timeZone: string;
  south: number;
  north: number;
  west: number;
  east: number;
  /** Offered as one-tap starting points. */
  picks: string[];
}

export const REGIONS: Region[] = [
  // The nine counties, from San Jose to Santa Rosa and out to Livermore.
  { name: 'SF Bay Area', timeZone: 'America/Los_Angeles', south: 36.95, north: 38.55, west: -123.05, east: -121.45, picks: ['San Francisco', 'Oakland', 'San Jose'] },
  // The five boroughs, plus the New Jersey waterfront.
  { name: 'New York City', timeZone: 'America/New_York', south: 40.49, north: 40.92, west: -74.26, east: -73.7, picks: ['Manhattan', 'Brooklyn', 'Queens'] },
];

export function regionAt({ latitude, longitude }: { latitude: number; longitude: number }): Region | undefined {
  return REGIONS.find((r) => latitude >= r.south && latitude <= r.north && longitude >= r.west && longitude <= r.east);
}

/** Minutes ahead of UTC in a time zone at a given moment, daylight saving included. */
export function utcOffset(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const there = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'));
  return Math.round((there - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

export const regionNames = () => new Intl.ListFormat('en').format(REGIONS.map((r) => r.name));
