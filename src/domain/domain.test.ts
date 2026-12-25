import { describe, expect, it } from 'vitest';
import { restaurants } from '../data/restaurants';
import { openStatus, readyTimes, restaurantStatus } from './hours';
import { combineMenus, search, type Filters } from './search';
import { initialState, parseState, partnerUrl, priceCart, reduce } from './state';
import type { Diet, MenuItem, OpeningHours, Variant } from './types';

const daily = (...h: OpeningHours[]) => Array.from({ length: 7 }, () => h);
// 2026-06-03 is a Wednesday.
const wed = (h: number, m = 0) => new Date(2026, 5, 3, h, m);

describe('opening hours', () => {
  it('is open from the opening minute and closed at the closing minute', () => {
    const hours = daily(['09:00', '17:00']);
    expect(openStatus(hours, wed(9)).open).toBe(true);
    expect(openStatus(hours, wed(17))).toEqual({ open: false, opensAt: new Date(2026, 5, 4, 9) });
  });

  it('stays open past midnight on the day it opened', () => {
    const hours = daily(['17:00', '01:00']);
    hours[3] = []; // closed Wednesday
    expect(openStatus(hours, wed(0, 30))).toEqual({ open: true, closesAt: wed(1) });
    expect(openStatus(hours, wed(18)).open).toBe(false);
  });

  it('treats round-the-clock hours as never closing', () => {
    expect(openStatus(daily(['00:00', '24:00']), wed(23, 59))).toEqual({ open: true });
  });

  it('finds the evening opening during an afternoon break', () => {
    expect(openStatus(daily(['11:30', '14:30'], ['17:00', '23:00']), wed(15)).opensAt).toEqual(wed(17));
  });

  it('copes with no hours at all', () => {
    expect(openStatus(daily(), wed(12))).toEqual({ open: false });
    expect(readyTimes(daily(), wed(12))).toEqual([]);
  });

  it('offers quarter-hour ready times, moving to the next opening near closing', () => {
    const hours = daily(['09:00', '17:00']);
    expect(readyTimes(hours, wed(16, 5))).toEqual([wed(16, 45), wed(17)]);
    expect(readyTimes(hours, wed(16, 50))[0]).toEqual(new Date(2026, 5, 4, 9, 30));
  });
});

describe('search', () => {
  const find = (change: Partial<Filters>, blocked: string[] = [], now = wed(19)) =>
    search(restaurants, { ...initialState.filters, ...change }, new Set(blocked), now);
  const names = (r: ReturnType<typeof find>) => r.flatMap((p) => p.dishes.map((d) => `${p.restaurant.id}/${d.item.id}`));

  it('hides closed places only while "open now" is on', () => {
    expect(find({}, [], wed(4)).map((p) => p.restaurant.id)).toEqual(['night-owl']);
    expect(find({ openNow: false }, [], wed(4))).toHaveLength(restaurants.length);
  });

  it('never shows blocked places', () => {
    expect(find({ query: 'koji' })).toHaveLength(1);
    expect(find({ query: 'koji', openNow: false }, ['koji-corner'])).toHaveLength(0);
  });

  it('finds a dish across restaurants, and several dishes at once', () => {
    const lattes = find({ query: 'latte', openNow: false }).map((p) => p.restaurant.id);
    expect(lattes).toEqual(['honeycomb-cafe', 'hilltop-creamery']);
    const both = names(find({ query: 'lattes, ramen', openNow: false }));
    expect(both).toContain('koji-corner/salt-broth-ramen');
    expect(both).toContain('hilltop-creamery/latte');
  });

  it('ignores accents and plurals', () => {
    expect(names(find({ query: 'jalapenos' }))).toEqual(['casa-azulejo/chips-and-jalapeno-salsa']);
  });

  it('requires one choice to meet every diet, not a mix of choices', () => {
    const [burrito] = find({ query: 'burrito', diets: ['vegan', 'soy-free'] })[0]!.dishes;
    expect(burrito!.variants.map((v) => v.label)).toEqual(['Roasted vegetables']);
  });

  it('counts vegan dishes as vegetarian but not the reverse', () => {
    expect(names(find({ diets: ['vegetarian'] }))).toContain('casa-azulejo/jackfruit-tacos');
    expect(names(find({ diets: ['vegan'] }))).not.toContain('casa-azulejo/quesadilla');
  });

  it('filters whole kitchens by how vegan they are', () => {
    const ids = (kitchen: Filters['kitchen']) => find({ kitchen, openNow: false }).map((p) => p.restaurant.id).sort();
    expect(ids('vegan')).toEqual(['fennel-street', 'moonrise-greens']);
    expect(ids('nearly-vegan')).toEqual(['fennel-street', 'honeycomb-cafe', 'moonrise-greens']);
    expect(ids('vegetarian')).toEqual(['fennel-street', 'golden-ladle', 'hilltop-creamery', 'honeycomb-cafe', 'moonrise-greens']);
  });

  it('sorts by the cheapest matching dish', () => {
    const prices = find({ sort: 'cheapest' }).map((p) => p.dishes[0]!.variants[0]!.price);
    expect(prices).toEqual([...prices].sort((a, b) => a! - b!));
  });
});

describe('combined menu', () => {
  const places = (change: Partial<Filters>) => search(restaurants, { ...initialState.filters, openNow: false, ...change }, new Set(), wed(19));

  it('holds every matching dish from every place exactly once', () => {
    const entries = combineMenus(places({}), 'nearest').flatMap((s) => s.entries);
    expect(entries).toHaveLength(restaurants.reduce((n, r) => n + r.menu.length, 0));
  });

  it('puts the same course from different places together, cheapest first when asked', () => {
    const [drinks, ...rest] = combineMenus(places({ query: 'latte', sort: 'cheapest' }), 'cheapest');
    expect(rest).toEqual([]);
    expect(drinks!.entries.map((e) => [e.place.restaurant.id, e.dish.variants[0]!.price])).toEqual([['honeycomb-cafe', 495], ['hilltop-creamery', 550]]);
  });
});

describe('sample data', () => {
  it('is consistent with its own labels', () => {
    for (const r of restaurants) {
      expect(new Set(r.menu.map((i) => i.id)).size).toBe(r.menu.length);
      for (const v of r.menu.flatMap((i) => i.variants)) {
        expect(v.diets.includes('vegan') && v.diets.includes('grass-fed-milk')).toBe(false);
        if (r.kitchen === 'vegan') expect(v.diets).toContain('vegan');
        if (r.kitchen === 'vegetarian' || r.kitchen === 'nearly-vegan') expect(v.diets.includes('vegan') || v.diets.includes('vegetarian')).toBe(true);
      }
    }
  });
});

describe('orders and blocking', () => {
  const add = { type: 'add', restaurantId: 'casa-azulejo', itemId: 'burrito', variantId: 'carnitas' } as const;
  const casa = restaurants.find((r) => r.id === 'casa-azulejo')!;

  it('merges repeats, keeps different choices apart and prices both', () => {
    let s = reduce(reduce(initialState, add), add);
    s = reduce(s, { ...add, variantId: 'soy-chorizo' });
    expect(s.carts['casa-azulejo']).toHaveLength(2);
    expect(priceCart(casa, s.carts['casa-azulejo']!).subtotal).toBe(1295 * 2 + 1245);
  });

  it('removes the order once its last dish goes', () => {
    const s = reduce(reduce(initialState, add), { ...add, type: 'quantity', quantity: 0 });
    expect(s.carts).toEqual({});
  });

  it('brings an unfinished order back when a place is unblocked', () => {
    let s = reduce(initialState, add);
    s = reduce(s, { type: 'block', restaurantId: 'casa-azulejo', block: { reason: '', at: '' } });
    s = reduce(s, { type: 'unblock', restaurantId: 'casa-azulejo' });
    expect(s.blocked).toEqual({});
    expect(s.carts['casa-azulejo']).toHaveLength(1);
  });

  it('survives damaged storage and keeps diets between visits', () => {
    expect(parseState('{nope')).toEqual(initialState);
    expect(parseState('[]')).toEqual(initialState);
    const s = parseState(JSON.stringify({ filters: { diets: ['vegan', 'bogus'], query: 'old', kitchen: 'x' } }));
    expect(s.filters).toEqual({ ...initialState.filters, diets: ['vegan'] });
  });

  it('escapes restaurant names in delivery app links', () => {
    expect(partnerUrl('ubereats', { name: 'Salt & Lime' })).toBe('https://www.ubereats.com/search?q=Salt%20%26%20Lime');
    const partnerLinks = { doordash: 'https://www.doordash.com/store/1/' };
    expect(partnerUrl('doordash', { name: 'Salt & Lime', partnerLinks })).toBe(partnerLinks.doordash);
  });
});

describe('live restaurants', () => {
  const base = restaurants[0]!;
  const filters = { ...initialState.filters, openNow: false };

  it('uses the restaurant’s own clock when it is in another time zone', () => {
    const noon = new Date(Date.UTC(2026, 5, 3, 12));
    const r = { ...base, hours: daily(['09:00', '17:00']) };
    expect(restaurantStatus({ ...r, utcOffsetMinutes: 0 }, noon).open).toBe(true);
    expect(restaurantStatus({ ...r, utcOffsetMinutes: 9 * 60 }, noon).open).toBe(false);
  });

  it('treats unlisted hours as unknown, not open', () => {
    const { hours: _, ...r } = base;
    expect(restaurantStatus(r, wed(12))).toEqual({ open: false, unknown: true });
  });

  it('shows guessed labels only when asked, and lists dishes without a price last', () => {
    const v = (price: number | null, diets: Diet[], likely: Diet[] = []) => [{ id: 'x', label: '', price, diets, likely }] as [Variant];
    const menu: MenuItem[] = [
      { id: 'a', name: 'Dal', description: '', course: 'plates', variants: v(null, ['vegan']) },
      { id: 'b', name: 'Beans', description: '', course: 'plates', variants: v(500, [], ['vegan']) },
    ];
    const find = (includeLikely: boolean) =>
      search([{ ...base, menu }], { ...filters, diets: ['vegetarian'], includeLikely, sort: 'cheapest' }, new Set(), wed(12)).flatMap((p) => p.dishes.map((d) => d.item.id));
    expect(find(false)).toEqual(['a']);
    expect(find(true)).toEqual(['b', 'a']);
  });
});
