import { regionAt } from '../src/domain/regions.ts';
import type { OpeningHours, Restaurant } from '../src/domain/types.ts';
import type { Site } from './restaurantStore.ts';

/*
 * Google Places API (New). Google's terms only allow storing place IDs, so
 * nothing from here is written to disk: every search asks Google again.
 */

const API = 'https://places.googleapis.com/v1';

const FIELDS = [
  'id', 'displayName', 'shortFormattedAddress', 'formattedAddress', 'location', 'primaryType', 'primaryTypeDisplayName',
  'businessStatus', 'nationalPhoneNumber', 'websiteUri', 'googleMapsUri', 'currentOpeningHours.periods',
  'regularOpeningHours.periods', 'utcOffsetMinutes', 'takeout', 'delivery',
];

export interface LatLng {
  latitude: number;
  longitude: number;
}

interface Point {
  day: number;
  hour?: number;
  minute?: number;
  truncated?: boolean;
}

export interface Period {
  open: Point;
  close?: Point;
}

export interface Place {
  id: string;
  displayName?: { text: string };
  shortFormattedAddress?: string;
  formattedAddress?: string;
  location?: LatLng;
  primaryType?: string;
  primaryTypeDisplayName?: { text: string };
  businessStatus?: string;
  nationalPhoneNumber?: string;
  websiteUri?: string;
  googleMapsUri?: string;
  currentOpeningHours?: { periods?: Period[] };
  regularOpeningHours?: { periods?: Period[] };
  utcOffsetMinutes?: number;
  takeout?: boolean;
  delivery?: boolean;
}

export class PlacesError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class Places {
  readonly #key: string;
  readonly #fetch: typeof fetch;
  constructor(key: string, fetchImpl: typeof fetch = fetch) {
    this.#key = key;
    this.#fetch = fetchImpl;
  }

  async #call<T>(path: string, mask: string, body?: unknown): Promise<T> {
    const res = await this.#fetch(`${API}/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': this.#key, 'X-Goog-FieldMask': mask },
      signal: AbortSignal.timeout(15_000),
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) {
      const detail = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      throw new PlacesError(res.status, detail?.error?.message ?? `Google Places answered ${res.status}`);
    }
    return (await res.json()) as T;
  }

  /** The 20 nearest places to eat (Google's limit), or the best matches for a search such as "ramen". */
  async restaurants(origin: LatLng, query: string): Promise<Restaurant[]> {
    const circle = { center: origin, radius: query ? 5000 : 3000 };
    const mask = FIELDS.map((f) => `places.${f}`).join(',');
    const { places = [] } = query
      ? await this.#call<{ places?: Place[] }>('places:searchText', mask, {
          textQuery: `${query} restaurant`, pageSize: 20, rankPreference: 'RELEVANCE', locationBias: { circle },
        })
      : await this.#call<{ places?: Place[] }>('places:searchNearby', mask, {
          includedTypes: ['restaurant', 'cafe', 'bakery'], maxResultCount: 20, rankPreference: 'DISTANCE', locationRestriction: { circle },
        });
    return places
      .filter((p) => p.location && (p.businessStatus ?? 'OPERATIONAL') === 'OPERATIONAL')
      .map((p) => toRestaurant(p, origin));
  }

  /** Turns "Mission District" or a street address into a point. */
  async locate(text: string): Promise<{ location: LatLng; label: string } | undefined> {
    const { places = [] } = await this.#call<{ places?: Place[] }>(
      'places:searchText', 'places.location,places.displayName,places.formattedAddress', { textQuery: text, pageSize: 1 },
    );
    const [place] = places;
    return place?.location ? { location: place.location, label: place.formattedAddress ?? place.displayName?.text ?? text } : undefined;
  }

  /** Where to read about a place. Has no website if we haven't launched there. */
  async site(placeId: string): Promise<Site> {
    const place = await this.#call<Place>(`places/${encodeURIComponent(placeId)}`, 'websiteUri,location');
    const region = place.location && regionAt(place.location)?.name;
    return region ? { region, ...(place.websiteUri ? { website: place.websiteUri } : {}) } : {};
  }
}

export function toRestaurant(p: Place, origin: LatLng): Restaurant {
  const periods = p.currentOpeningHours?.periods ?? p.regularOpeningHours?.periods;
  const kitchen = p.primaryType === 'vegan_restaurant' ? 'vegan' : p.primaryType === 'vegetarian_restaurant' ? 'vegetarian' : 'any';
  return {
    id: p.id,
    name: p.displayName?.text ?? 'Unnamed restaurant',
    cuisine: p.primaryTypeDisplayName?.text ?? 'Restaurant',
    address: p.shortFormattedAddress ?? p.formattedAddress ?? '',
    phone: p.nationalPhoneNumber ?? '',
    miles: p.location ? Math.round(milesBetween(origin, p.location) * 10) / 10 : 0,
    kitchen,
    ...(kitchen === 'any' ? {} : { kitchenNote: 'That is how Google lists it. Check with the restaurant.' }),
    ...(periods ? { hours: weeklyHours(periods) } : {}),
    ...(p.utcOffsetMinutes === undefined ? {} : { utcOffsetMinutes: p.utcOffsetMinutes }),
    pickup: p.takeout !== false,
    ...(p.delivery ? { delivery: {} } : {}),
    partners: ['doordash', 'ubereats', 'grubhub'],
    menu: [],
    live: {
      menu: p.websiteUri ? 'unread' : 'none',
      menuSources: [],
      ...(p.websiteUri ? { website: p.websiteUri } : {}),
      ...(p.googleMapsUri ? { mapsUrl: p.googleMapsUri } : {}),
    },
  };
}

const DAY = 24 * 60;
const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Google's open/close points as opening hours per weekday. */
export function weeklyHours(periods: Period[]): OpeningHours[][] {
  const week: OpeningHours[][] = Array.from({ length: 7 }, () => []);
  for (const { open, close } of periods) {
    if (!close || (open.truncated && close.truncated)) return week.map((): OpeningHours[] => [['00:00', '24:00']]); // Never closes.
    let start = (open.hour ?? 0) * 60 + (open.minute ?? 0);
    let end = (close.hour ?? 0) * 60 + (close.minute ?? 0);
    if (close.truncated && end === DAY - 1) end = DAY; // Cut off at 11:59 pm by Google, not by the restaurant.
    let days = (close.day - open.day + 7) % 7;
    if (days === 0 && end <= start) days = 7;
    let day = open.day;
    for (; days > 1 || (days === 1 && end > start); days--) {
      week[day]!.push([clock(start), '24:00']); // Open for more than a day at a stretch.
      start = 0;
      day = (day + 1) % 7;
    }
    if (days === 1 || end > start) week[day]!.push([clock(start), clock(end)]);
  }
  return week;
}

export function milesBetween(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
}
