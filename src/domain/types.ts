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
  /** Cents. */
  price: number;
  diets: Diet[];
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

export interface Restaurant {
  id: string;
  name: string;
  cuisine: string;
  address: string;
  phone: string;
  miles: number;
  kitchen: Kitchen;
  kitchenNote?: string;
  /** Indexed by weekday, Sunday first. */
  hours: OpeningHours[][];
  pickup: boolean;
  delivery?: { fee: number; minimum: number };
  partners: Partner[];
  menu: MenuItem[];
}
