import type { Filters } from './search';
import { DIETS, KITCHENS, PARTNERS, type Method, type Partner, type Restaurant } from './types';

export interface CartLine {
  itemId: string;
  variantId: string;
  quantity: number;
}

export interface OrderLine {
  name: string;
  choice: string;
  quantity: number;
  price: number | null;
}

export interface SavedOrder {
  id: string;
  restaurantId: string;
  restaurantName: string;
  method: Method;
  lines: OrderLine[];
  total: number;
  currency?: string;
  /** ISO timestamps. */
  savedAt: string;
  readyAt?: string;
  address?: string;
}

export interface Block {
  reason: string;
  at: string;
  name?: string;
}

export interface AppState {
  filters: Filters;
  /** One unfinished order per restaurant, since each is ordered separately. */
  carts: Record<string, CartLine[]>;
  orders: SavedOrder[];
  blocked: Record<string, Block>;
}

export const initialState: AppState = {
  filters: { query: '', diets: [], includeLikely: false, kitchen: 'any', openNow: true, method: 'any', sort: 'nearest', view: 'dishes', course: 'all' },
  carts: {},
  orders: [],
  blocked: {},
};

export type Action =
  | { type: 'filter'; change: Partial<Filters> }
  | { type: 'add'; restaurantId: string; itemId: string; variantId: string }
  | { type: 'quantity'; restaurantId: string; itemId: string; variantId: string; quantity: number }
  | { type: 'save-order'; order: SavedOrder }
  | { type: 'block'; restaurantId: string; block: Block }
  | { type: 'unblock'; restaurantId: string };

const sameLine = (a: CartLine, b: { itemId: string; variantId: string }) => a.itemId === b.itemId && a.variantId === b.variantId;

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _removed, ...rest } = record;
  return rest;
}

export function reduce(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'filter':
      return { ...state, filters: { ...state.filters, ...action.change } };
    case 'add': {
      const line = state.carts[action.restaurantId]?.find((l) => sameLine(l, action));
      return reduce(state, { ...action, type: 'quantity', quantity: (line?.quantity ?? 0) + 1 });
    }
    case 'quantity': {
      const { restaurantId, itemId, variantId, quantity } = action;
      const lines = state.carts[restaurantId] ?? [];
      const next = lines.some((l) => sameLine(l, action))
        ? lines.map((l) => (sameLine(l, action) ? { ...l, quantity } : l)).filter((l) => l.quantity > 0)
        : quantity > 0
          ? [...lines, { itemId, variantId, quantity }]
          : lines;
      return { ...state, carts: next.length ? { ...state.carts, [restaurantId]: next } : without(state.carts, restaurantId) };
    }
    case 'save-order':
      return { ...state, orders: [action.order, ...state.orders], carts: without(state.carts, action.order.restaurantId) };
    // The unfinished order is kept but hidden, so unblocking brings it back.
    case 'block':
      return { ...state, blocked: { ...state.blocked, [action.restaurantId]: action.block } };
    case 'unblock':
      return { ...state, blocked: without(state.blocked, action.restaurantId) };
  }
}

/** Prices the cart from the current menu, dropping anything no longer sold. */
export function priceCart(restaurant: Restaurant, cart: CartLine[]) {
  const lines = cart.flatMap((line) => {
    const item = restaurant.menu.find((i) => i.id === line.itemId);
    const variant = item?.variants.find((v) => v.id === line.variantId);
    return item && variant ? [{ ...line, item, variant }] : [];
  });
  return {
    lines,
    subtotal: lines.reduce((sum, l) => sum + (l.variant.price ?? 0) * l.quantity, 0),
    /** Some dishes have no listed price, so the subtotal is too low. */
    incomplete: lines.some((l) => l.variant.price === null),
  };
}

export function orderText(restaurant: Restaurant, cart: CartLine[]): string {
  const { lines } = priceCart(restaurant, cart);
  return [restaurant.name, ...lines.map((l) => `${l.quantity} x ${l.item.name}${l.variant.label ? ` (${l.variant.label})` : ''}`)].join('\n');
}

/**
 * Delivery apps have no public way to fill a cart for someone, so this opens the
 * restaurant's page there, or the app's search when we don't know that page.
 */
export function partnerUrl(partner: Partner, r: Pick<Restaurant, 'name' | 'partnerLinks'>): string {
  const link = r.partnerLinks?.[partner];
  if (link) return link;
  const q = encodeURIComponent(r.name);
  switch (partner) {
    case 'doordash':
      return `https://www.doordash.com/search/store/${q}/`;
    case 'ubereats':
      return `https://www.ubereats.com/search?q=${q}`;
    case 'grubhub':
      return `https://www.grubhub.com/search?queryText=${q}`;
  }
}

export function methodName(method: Method): string {
  return method === 'pickup' ? 'Pickup' : method === 'delivery' ? 'Delivery' : PARTNERS[method];
}

const STORAGE_KEY = 'food-finder:v1';
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads saved state, falling back to defaults for anything missing or damaged. */
export function parseState(json: string | null): AppState {
  let saved: unknown;
  try {
    saved = JSON.parse(json ?? 'null');
  } catch {
    return initialState;
  }
  if (!isRecord(saved)) return initialState;
  const f = isRecord(saved.filters) ? (saved.filters as Partial<Filters>) : {};
  return {
    // Dietary needs carry over between visits. The search itself starts fresh.
    filters: {
      ...initialState.filters,
      diets: Array.isArray(f.diets) ? f.diets.filter((d) => Object.hasOwn(DIETS, d)) : [],
      kitchen: f.kitchen && Object.hasOwn(KITCHENS, f.kitchen) ? f.kitchen : 'any',
    },
    carts: isRecord(saved.carts) ? (saved.carts as AppState['carts']) : {},
    orders: Array.isArray(saved.orders) ? (saved.orders as SavedOrder[]) : [],
    blocked: isRecord(saved.blocked) ? (saved.blocked as AppState['blocked']) : {},
  };
}

export function loadState(): AppState {
  try {
    return parseState(localStorage.getItem(STORAGE_KEY));
  } catch {
    return initialState;
  }
}

export function storeState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be full or turned off. The app still works for this visit.
  }
}
