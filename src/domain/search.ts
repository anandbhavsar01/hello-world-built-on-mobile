import { restaurantStatus, type OpenStatus } from './hours';
import { COURSES, KITCHENS, type Course, type Diet, type Kitchen, type MenuItem, type Method, type Restaurant, type Variant } from './types';

export interface Filters {
  /** Commas separate things to look for, e.g. "ramen, oat latte" finds either. */
  query: string;
  diets: Diet[];
  /** Also accept labels the AI worked out from ingredients. */
  includeLikely: boolean;
  kitchen: Kitchen;
  openNow: boolean;
  method: Method | 'any';
  sort: 'nearest' | 'cheapest';
  view: 'dishes' | 'restaurants';
  course: Course | 'all';
}

export interface DishMatch {
  item: MenuItem;
  /** Only the choices that meet every chosen diet, cheapest first. */
  variants: Variant[];
}

export interface PlaceMatch {
  restaurant: Restaurant;
  status: OpenStatus;
  dishes: DishMatch[];
}

export type DietFilter = Pick<Filters, 'diets' | 'includeLikely'>;

export function meetsDiets(variant: Variant, { diets, includeLikely }: DietFilter): boolean {
  const labels = includeLikely ? [...variant.diets, ...(variant.likely ?? [])] : variant.diets;
  return diets.every((d) => labels.includes(d) || (d === 'vegetarian' && labels.includes('vegan')));
}

export function dishMatch(item: MenuItem, wanted: DietFilter): DishMatch | undefined {
  const variants = item.variants.filter((v) => meetsDiets(v, wanted)).sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  return variants.length ? { item, variants } : undefined;
}

const KITCHEN_ORDER = Object.keys(KITCHENS) as Kitchen[];

export function offers(r: Restaurant, method: Method): boolean {
  if (method === 'pickup') return r.pickup;
  if (method === 'delivery') return r.delivery !== undefined;
  // For real restaurants, only a link on their own site proves they are on an app.
  return r.live ? r.partnerLinks?.[method] !== undefined : r.partners.includes(method);
}

/** Everything about a place except its dishes: blocked, open, kitchen and how to get it. */
function placeFits(r: Restaurant, status: OpenStatus, filters: Filters, blocked: ReadonlySet<string>): boolean {
  return (
    !blocked.has(r.id) &&
    KITCHEN_ORDER.indexOf(r.kitchen) >= KITCHEN_ORDER.indexOf(filters.kitchen) &&
    (filters.method === 'any' || offers(r, filters.method)) &&
    (!filters.openNow || status.open)
  );
}

/** Places that fit but have no menu to search yet, nearest first. */
export function withoutMenus(restaurants: Restaurant[], filters: Filters, blocked: ReadonlySet<string>, now: Date) {
  return restaurants
    .map((restaurant) => ({ restaurant, status: restaurantStatus(restaurant, now) }))
    // The menu may be what tells us how vegan the kitchen is, so that filter waits for it.
    .filter(({ restaurant: r, status }) => !r.menu.length && placeFits(r, status, { ...filters, kitchen: 'any' }, blocked))
    .sort(nearest);
}

function nearest(a: { restaurant: Restaurant }, b: { restaurant: Restaurant }): number {
  return (a.restaurant.miles ?? Infinity) - (b.restaurant.miles ?? Infinity) || 0;
}

/** Lower-case words without accents or a plural "s", so "jalapenos" finds "Jalapeño". */
function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => (w.length > 3 && !w.endsWith('ss') ? w.replace(/s$/, '') : w));
}

function hasAll(wanted: string[], text: string): boolean {
  const available = words(text);
  return wanted.every((w) => available.some((a) => a.startsWith(w)));
}

export function search(restaurants: Restaurant[], filters: Filters, blocked: ReadonlySet<string>, now: Date): PlaceMatch[] {
  const terms = filters.query.split(',').map(words).filter((t) => t.length);
  const places: PlaceMatch[] = [];

  for (const restaurant of restaurants) {
    const status = restaurantStatus(restaurant, now);
    if (!placeFits(restaurant, status, filters, blocked)) continue;

    const wholeMenu = !terms.length || terms.some((t) => hasAll(t, `${restaurant.name} ${restaurant.cuisine}`));
    const dishes = restaurant.menu.flatMap((item) => {
      const dish = dishMatch(item, filters);
      if (!dish) return [];
      if (wholeMenu) return [dish];
      // Match choice by choice, so "oat latte" finds the latte with oat milk picked.
      const variants = dish.variants.filter((v) => terms.some((t) => hasAll(t, `${item.name} ${item.description} ${v.label}`)));
      return variants.length ? [{ item, variants }] : [];
    });
    if (!dishes.length) continue;
    if (filters.sort === 'cheapest') dishes.sort(byPrice);
    places.push({ restaurant, status, dishes });
  }

  return places.sort((a, b) =>
    filters.sort === 'cheapest' ? byPrice(a.dishes[0]!, b.dishes[0]!) || nearest(a, b) : nearest(a, b),
  );
}

export interface MenuSection {
  course: Course;
  entries: { place: PlaceMatch; dish: DishMatch }[];
}

/** Merges every place's matching dishes into one menu, split into courses. */
export function combineMenus(places: PlaceMatch[], sort: Filters['sort']): MenuSection[] {
  const entries = places.flatMap((place) => place.dishes.map((dish) => ({ place, dish })));
  // Places arrive nearest first (or by cheapest dish), and sorting keeps that order for ties.
  if (sort === 'cheapest') entries.sort((a, b) => byPrice(a.dish, b.dish));
  return (Object.keys(COURSES) as Course[])
    .map((course) => ({ course, entries: entries.filter((e) => e.dish.item.course === course) }))
    .filter((section) => section.entries.length > 0);
}

/** Cheapest choice first; dishes without a listed price go last. */
function byPrice(a: DishMatch, b: DishMatch): number {
  const [x, y] = [a.variants[0]!.price, b.variants[0]!.price];
  if (x === null || y === null) return Number(x === null) - Number(y === null);
  return x - y;
}
