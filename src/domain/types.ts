export const DIETS = {
  vegan: 'Vegan',
  vegetarian: 'Vegetarian',
  organic: 'Organic',
  'soy-free': 'Soy-free',
  'grass-fed-milk': 'Grass-fed milk',
  'gluten-free': 'Gluten-free',
  'nut-free': 'Nut-free',
} as const;
export type Diet = keyof typeof DIETS;

/** The sections of the combined menu, in the order they are shown. */
export const COURSES = {
  plates: 'Bowls and plates',
  handhelds: 'Burgers, tacos and wraps',
  noodles: 'Noodles and soup',
  pizza: 'Pizza',
  breakfast: 'Breakfast',
  sides: 'Sides and salads',
  sweets: 'Sweets',
  drinks: 'Drinks',
} as const;
export type Course = keyof typeof COURSES;

/** How plant-based the whole kitchen is, loosest first. Each level includes the ones after it. */
export const KITCHENS = {
  any: 'Any',
  vegetarian: 'Vegetarian',
  'nearly-vegan': '99% vegan',
  vegan: '100% vegan',
} as const;
export type Kitchen = keyof typeof KITCHENS;

export const PARTNERS = {
  doordash: 'DoorDash',
  ubereats: 'Uber Eats',
  grubhub: 'Grubhub',
} as const;
export type Partner = keyof typeof PARTNERS;
export type Method = 'pickup' | 'delivery' | Partner;

/**
 * One way to order a dish, such as a latte with oat milk. Diet labels live here
 * because the choice can change them. A label is only listed when the restaurant
 * states it; a missing label means "not stated", never "contains".
 */
export interface Variant {
  id: string;
  label: string;
  /** Hundredths of the restaurant's currency. Null when the menu shows no price. */
  price: number | null;
  /** Labels the restaurant itself states. */
  diets: Diet[];
  /** Labels the AI worked out from the ingredients. Never treated as stated. */
  likely?: Diet[];
}

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  course: Course;
  variants: [Variant, ...Variant[]];
}

/** "HH:MM" pairs. A closing time at or before the opening time runs past midnight. */
export type OpeningHours = [open: string, close: string];

/** Facts a restaurant publishes about itself. Ours to store, unlike Google's. */
export interface Profile {
  name?: string;
  phone?: string;
  address?: string;
  hours?: OpeningHours[][];
  /** Its own pages on delivery apps, found as links on its site. */
  partnerLinks?: Partial<Record<Partner, string>>;
}

/** What the AI got out of a restaurant's website, PDF or photo. */
export interface ReadMenu {
  profile?: Profile;
  items: MenuItem[];
  currency?: string;
  kitchen?: Kitchen;
  kitchenNote?: string;
  /** Pages the menu came from. Empty for photos. */
  sources: string[];
  readAt: string;
}

export interface Restaurant {
  id: string;
  name: string;
  cuisine: string;
  address: string;
  phone: string;
  /** Absent when it was looked up by ID rather than found near someone. */
  miles?: number;
  kitchen: Kitchen;
  kitchenNote?: string;
  /** Indexed by weekday, Sunday first. Absent when nobody lists them. */
  hours?: OpeningHours[][];
  /** Set when the restaurant may be in another time zone than the phone. */
  utcOffsetMinutes?: number;
  pickup: boolean;
  /** Fee and minimum are absent when only the restaurant knows them. */
  delivery?: { fee?: number; minimum?: number };
  partners: Partner[];
  partnerLinks?: Partial<Record<Partner, string>>;
  menu: MenuItem[];
  currency?: string;
  /** Absent on sample restaurants. */
  live?: {
    menu: 'unread' | 'ready' | 'none';
    menuSources: string[];
    menuReadAt?: string;
    website?: string;
    mapsUrl?: string;
  };
}

export function withMenu(r: Restaurant, menu: ReadMenu | null): Restaurant {
  if (menu?.profile) {
    // Google's answer is from today and knows about holidays, so the site only fills gaps.
    const { phone, address, hours, partnerLinks } = menu.profile;
    r = { ...r, phone: r.phone || (phone ?? ''), address: r.address || (address ?? ''), ...((r.hours ?? hours) ? { hours: r.hours ?? hours } : {}), ...(partnerLinks ? { partnerLinks } : {}) };
  }
  if (!menu?.items.length) return { ...r, live: { menuSources: [], ...r.live, menu: 'none' } };
  return {
    ...r,
    menu: menu.items,
    ...(menu.currency ? { currency: menu.currency } : {}),
    ...(menu.kitchen ? { kitchen: menu.kitchen, kitchenNote: menu.kitchenNote } : {}),
    live: { ...r.live, menu: 'ready', menuSources: menu.sources, menuReadAt: menu.readAt },
  };
}
