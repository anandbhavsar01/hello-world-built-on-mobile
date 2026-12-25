import { openStatus, type OpenStatus } from './hours';
import { COURSES, KITCHENS, type Course, type Diet, type Kitchen, type MenuItem, type Method, type Restaurant, type Variant } from './types';

export interface Filters {
  /** Commas separate things to look for, e.g. "ramen, oat latte" finds either. */
  query: string;
  diets: Diet[];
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

export function meetsDiets(variant: Variant, diets: Diet[]): boolean {
  return diets.every((d) => variant.diets.includes(d) || (d === 'vegetarian' && variant.diets.includes('vegan')));
}

export function dishMatch(item: MenuItem, diets: Diet[]): DishMatch | undefined {
  const variants = item.variants.filter((v) => meetsDiets(v, diets)).sort((a, b) => a.price - b.price);
  return variants.length ? { item, variants } : undefined;
}

const KITCHEN_ORDER = Object.keys(KITCHENS) as Kitchen[];

export function offers(r: Restaurant, method: Method): boolean {
  if (method === 'pickup') return r.pickup;
  if (method === 'delivery') return r.delivery !== undefined;
  return r.partners.includes(method);
}

/** Lower-case words without accents or a plural "s", so "jalapenos" finds "Jalapeño". */
function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 && !w.endsWith('ss') ? w.replace(/s$/, '') : w));
}

function hasAll(wanted: string[], text: string): boolean {
  const available = words(text);
  return wanted.every((w) => available.some((a) => a.startsWith(w)));
}

export function search(restaurants: Restaurant[], filters: Filters, blocked: ReadonlySet<string>, now: Date): PlaceMatch[] {
  const terms = filters.query.split(',').map(words).filter((t) => t.length);
  const minKitchen = KITCHEN_ORDER.indexOf(filters.kitchen);
  const places: PlaceMatch[] = [];

  for (const restaurant of restaurants) {
    if (blocked.has(restaurant.id)) continue;
    if (KITCHEN_ORDER.indexOf(restaurant.kitchen) < minKitchen) continue;
    if (filters.method !== 'any' && !offers(restaurant, filters.method)) continue;
    const status = openStatus(restaurant.hours, now);
    if (filters.openNow && !status.open) continue;

    const wholeMenu = !terms.length || terms.some((t) => hasAll(t, `${restaurant.name} ${restaurant.cuisine}`));
    const dishes = restaurant.menu.flatMap((item) => {
      const dish = dishMatch(item, filters.diets);
      if (!dish) return [];
      if (wholeMenu) return [dish];
      // Match choice by choice, so "oat latte" finds the latte with oat milk picked.
      const variants = dish.variants.filter((v) => terms.some((t) => hasAll(t, `${item.name} ${item.description} ${v.label}`)));
      return variants.length ? [{ item, variants }] : [];
    });
    if (!dishes.length) continue;
    if (filters.sort === 'cheapest') dishes.sort((a, b) => fromPrice(a) - fromPrice(b));
    places.push({ restaurant, status, dishes });
  }

  const nearest = (a: PlaceMatch, b: PlaceMatch) => a.restaurant.miles - b.restaurant.miles;
  return places.sort((a, b) =>
    filters.sort === 'cheapest' ? fromPrice(a.dishes[0]!) - fromPrice(b.dishes[0]!) || nearest(a, b) : nearest(a, b),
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
  if (sort === 'cheapest') entries.sort((a, b) => fromPrice(a.dish) - fromPrice(b.dish));
  return (Object.keys(COURSES) as Course[])
    .map((course) => ({ course, entries: entries.filter((e) => e.dish.item.course === course) }))
    .filter((section) => section.entries.length > 0);
}

export function fromPrice(dish: DishMatch): number {
  return dish.variants[0]!.price;
}
