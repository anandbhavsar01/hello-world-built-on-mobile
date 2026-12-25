import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openStatus } from '../src/domain/hours.ts';
import { regionAt, utcOffset } from '../src/domain/regions.ts';
import type { ReadMenu, Restaurant } from '../src/domain/types.ts';
import { createApp } from './app.ts';
import { createDownloader, isPublicAddress, webUrl, type Download, type Downloader } from './download.ts';
import { Places, weeklyHours, type Period } from './places.ts';
import { toMenu, type Extraction } from './readMenu.ts';
import { DailyLimitError, RestaurantStore } from './restaurantStore.ts';
import { collectSources, parsePage, type Source } from './sources.ts';

const at = (day: number, h: number, m = 0) => new Date(2026, 5, 7 + day, h, m); // 7 June 2026 is a Sunday.
const p = (day: number, hour: number, minute = 0, truncated?: boolean) => ({ day, hour, minute, ...(truncated ? { truncated } : {}) });

describe('Google opening hours', () => {
  it('keeps closing times after midnight with the day they started', () => {
    const week = weeklyHours([{ open: p(5, 17), close: p(6, 2) }]);
    expect(week[5]).toEqual([['17:00', '02:00']]);
    expect(week[6]).toEqual([]);
    expect(openStatus(week, at(6, 1)).open).toBe(true);
  });
  it('understands midnight closing, lunch breaks and stretches over a day', () => {
    expect(weeklyHours([{ open: p(1, 11), close: p(2, 0) }])[1]).toEqual([['11:00', '00:00']]);
    expect(weeklyHours([{ open: p(1, 11), close: p(1, 14) }, { open: p(1, 17), close: p(1, 22) }])[1]).toHaveLength(2);
    const long = weeklyHours([{ open: p(5, 8), close: p(0, 20) }]);
    for (const [d, h] of [[5, 9], [6, 3], [6, 23], [7, 19]] as const) expect(openStatus(long, at(d, h)).open).toBe(true);
    expect(openStatus(long, at(7, 21)).open).toBe(false);
  });
  it('recognises places that never close, in both forms Google uses', () => {
    const forms: Period[][] = [[{ open: p(0, 0) }], [{ open: p(4, 0, 0, true), close: p(3, 23, 59, true) }]];
    for (const periods of forms) expect(openStatus(weeklyHours(periods), at(2, 4))).toEqual({ open: true });
  });
  it('handles a night cut in two by the start of the week', () => {
    const week = weeklyHours([{ open: p(5, 0, 0, true), close: p(5, 6) }, { open: p(4, 22), close: p(4, 23, 59, true) }]);
    expect(week[5]).toEqual([['00:00', '06:00']]);
    expect(week[4]).toEqual([['22:00', '24:00']]);
  });
});

describe('web addresses', () => {
  it('refuses private networks and odd addresses', async () => {
    for (const ip of ['127.0.0.1', '10.0.0.5', '192.168.1.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '0.0.0.0']) expect(isPublicAddress(ip), ip).toBe(false);
    expect(isPublicAddress('8.8.8.8')).toBe(true);
    for (const bad of ['http://127.0.0.1/', 'http://[::1]/', 'http://2130706433/', 'file:///etc/passwd', 'http://example.com:8080/', 'http://a:b@example.com/', 'nonsense']) expect(webUrl(bad), bad).toBeUndefined();
    expect(await createDownloader()('http://localhost/')).toBeUndefined();
  });
});

const site = (pages: Record<string, [type: string, body: string]>) => {
  const asked: string[] = [];
  const download: Downloader = async (url): Promise<Download | undefined> => {
    asked.push(url);
    const page = pages[url];
    return page && { url, type: page[0], body: Buffer.from(page[1]) };
  };
  return { asked, download };
};

describe('finding the menu on a site', () => {
  it('follows menu links to pages, PDFs, pictures and JSON, and skips the rest', async () => {
    const { asked, download } = site({
      'https://r.test/': ['text/html', '<p>Welcome</p><a href="/about">About</a><a href="/lunch.pdf">Lunch menu</a><a href="/food">Our <b>menu</b></a><a href="/api/menu">x</a><img src="/img/menu-1.jpg">'],
      'https://r.test/lunch.pdf': ['application/octet-stream', '%PDF-1.7'],
      'https://r.test/food': ['text/html', '<li>Dal $9<script>var secret=1</script><img alt="vegan" src="/v.svg"></li>'],
      'https://r.test/api/menu': ['application/json', '{"name":"Dal"}'],
      'https://r.test/img/menu-1.jpg': ['image/jpeg', 'jpg'],
    });
    const { sources } = await collectSources('https://r.test/', download);
    expect(sources.map((s) => `${s.kind} ${s.url.slice(14)}`).sort()).toEqual(['image /img/menu-1.jpg', 'pdf /lunch.pdf', 'text /api/menu', 'text /food']);
    expect(asked).not.toContain('https://r.test/about');
    const food = sources.find((s) => s.url.endsWith('/food'));
    expect(food?.kind === 'text' && food.text).toBe('Dal $9 [vegan]');
  });
  it('keeps menus published as structured data', () => {
    expect(parsePage('<script type="application/ld+json">{"@type":"Menu"}</script>', 'https://r.test/').text).toContain('"Menu"');
  });
  it('brings hours pages along with a menu, but never on their own', async () => {
    const hours: [string, string] = ['text/html', 'Hours: Mon 9-5'];
    const home = (links: string): [string, string] => ['text/html', `Hi <a href="/visit">Hours</a>${links}`];
    const kinds = async (pages: Record<string, [string, string]>) => (await collectSources('https://r.test/', site(pages).download)).sources.map((s) => s.url.slice(14));
    expect(await kinds({ 'https://r.test/': home(''), 'https://r.test/visit': hours })).toEqual([]);
    expect(await kinds({ 'https://r.test/': home('<a href="/m">Menu</a>'), 'https://r.test/visit': hours, 'https://r.test/m': ['text/html', 'Dal $9'] })).toEqual(['/m', '/visit']);
  });
  it('keeps the restaurant’s own delivery app pages and never downloads them', async () => {
    const { asked, download } = site({
      'https://r.test/': ['text/html', '<a href="https://www.doordash.com/store/dal-house-123/?utm=x">Order menu</a><a href="https://www.ubereats.com/">Menu on Uber Eats</a><a href="https://doordash.com.evil.test/store/1">x</a>'],
    });
    expect((await collectSources('https://r.test/', download)).partnerLinks).toEqual({ doordash: 'https://www.doordash.com/store/dal-house-123/' });
    expect(asked).toEqual(['https://r.test/']);
  });
  it('survives very deep markup quickly', () => {
    expect(parsePage('<div>'.repeat(200_000) + 'x', 'https://r.test/').text).toBe('x');
  });
});

const text = (t: string): Source => ({ kind: 'text', url: 'https://r.test/menu', text: t });
const label = (diet: Extraction['items'][0]['options'][0]['labels'][0]['diet'], quote: string | null) => ({ diet, basis: quote === null ? ('inferred' as const) : ('stated' as const), quote });
const item = (name: string, labels: ReturnType<typeof label>[] = [], price: number | null = 9.5) => ({ name, description: '', course: 'plates' as const, options: [{ label: '', price, labels }] });
const nobody: Extraction['restaurant'] = { name: null, phone: null, address: null, hours: null };
const extraction = (...items: Extraction['items']): Extraction => ({ restaurant: nobody, currency: 'USD', kitchen: null, items });

describe('checking what the AI read', () => {
  it('drops dishes and statements that are not in the text', () => {
    const menu = toMenu(extraction(item('Dal', [label('vegan', 'VG'), label('gluten-free', 'gluten free')]), item('Lobster')), [text('Dal (vg) 9.5')]);
    expect(menu.items.map((i) => i.name)).toEqual(['Dal']);
    expect(menu.items[0]!.variants[0]).toMatchObject({ price: 950, diets: ['vegan'] });
  });
  it('never passes a guess off as a statement, and never guesses allergens', () => {
    const [dal] = toMenu(extraction(item('Dal', [label('vegan', null), label('soy-free', null), label('organic', null)])), [text('Dal')]).items;
    expect(dal!.variants[0]).toMatchObject({ diets: [], likely: ['vegan'] });
  });
  it('accepts symbols as statements only when the menu has them', () => {
    const read = (t: string) => toMenu(extraction(item('Dal', [label('vegan', '🌱')])), [text(t)]).items[0]!.variants[0]!.diets;
    expect(read('Dal 🌱')).toEqual(['vegan']);
    expect(read('Dal')).toEqual([]);
  });
  it('keeps contact details and hours only when the site shows them', () => {
    const about = (phone: string, close: string) => ({ ...extraction(item('Dal')), restaurant: { name: 'Dal House', phone, address: '1 Test St', hours: { quote: 'Mon 5pm-1am', openings: [{ day: 'monday' as const, open: '17:00', close }] } } });
    const page = [text('Dal House, 1 Test St. (415) 555-0100. Mon 5pm-1am. Dal 9.50')];
    const { profile } = toMenu(about('415-555-0100', '01:00'), page);
    expect(profile).toMatchObject({ name: 'Dal House', phone: '415-555-0100', address: '1 Test St' });
    expect(profile!.hours![1]).toEqual([['17:00', '01:00']]);
    const wrong = toMenu(about('415-555-0199', '25:00'), page).profile!;
    expect(wrong.phone).toBeUndefined();
    expect(wrong.hours).toBeUndefined();
  });
  it('gives repeated dish names their own IDs and keeps missing prices missing', () => {
    const { items } = toMenu(extraction(item('Soup', [], null), item('Soup')), [{ kind: 'pdf', url: '', data: Buffer.from('') }]);
    expect(items.map((i) => i.id)).toEqual(['soup', 'soup-2']);
    expect(items[0]!.variants[0].price).toBeNull();
  });
});

describe('saved restaurants', () => {
  const DAY = 86_400_000;
  const id = 'ChIJtest12345';
  let clock: number;
  let page: string | undefined;
  let folder: string;
  const read = vi.fn(async (sources: Source[]): Promise<ReadMenu> => toMenu(extraction(item('Dal')), sources));
  const make = (readsPerDay = 10) =>
    new RestaurantStore({ folder, readsPerDay, read, now: () => clock, createDownloader: () => async (url) => (page === undefined ? undefined : { url, type: 'text/html', body: Buffer.from(page) }) });
  const website = async () => ({ website: 'https://r.test/', region: 'SF Bay Area' });

  beforeEach(async () => {
    clock = Date.UTC(2026, 0, 1);
    page = 'Dal $9.50';
    folder = await mkdtemp(join(tmpdir(), 'menus-'));
    read.mockClear();
  });

  it('reads a restaurant once, even for two people at once, and keeps it after a restart', async () => {
    const menus = make();
    await Promise.all([menus.get(id, website), menus.get(id, website)]);
    clock += 400 * DAY;
    expect((await make().get(id, website)).items).toHaveLength(1);
    expect(read).toHaveBeenCalledTimes(1);
  });
  it('checks again after a month, and only pays if the site changed', async () => {
    const menus = make();
    await menus.get(id, website);
    clock += 29 * DAY;
    expect(await menus.refreshDue(website)).toEqual({ checked: 0, failed: 0 });
    clock += 2 * DAY;
    expect(await menus.refreshDue(website)).toEqual({ checked: 1, failed: 0 });
    expect(read).toHaveBeenCalledTimes(1);
    expect((await menus.saved(id))!.readAt).toBe(new Date(clock).toISOString());
    clock += 31 * DAY;
    page = 'Dal $10';
    await menus.refreshDue(website);
    expect(read).toHaveBeenCalledTimes(2);
  });
  it('keeps the old menu when the site is down, and tries again within days', async () => {
    const menus = make();
    await menus.get(id, website);
    page = undefined;
    clock += 31 * DAY;
    await menus.refreshDue(website);
    expect((await menus.saved(id))!.items).toHaveLength(1);
    page = 'Dal $11';
    clock += 4 * DAY;
    await menus.refreshDue(website);
    expect(read).toHaveBeenCalledTimes(2);
  });
  it('stops at the daily limit without saving a wrong answer', async () => {
    const menus = make(1);
    await menus.get(id, website);
    await expect(menus.get(`${id}b`, website)).rejects.toThrow(DailyLimitError);
    expect(await readdir(folder)).toEqual([`${id}.json`]);
    clock += DAY;
    expect((await menus.get(`${id}b`, website)).items).toHaveLength(1);
  });
  it('refuses IDs that could leave its folder', async () => {
    await expect(make().get('../../etc/passwd', website)).rejects.toThrow();
  });
});

describe('regions', () => {
  it('covers the launch areas and nothing far away', () => {
    const name = (latitude: number, longitude: number) => regionAt({ latitude, longitude })?.name;
    for (const [lat, lng] of [[37.77, -122.42], [37.8, -122.27], [37.34, -121.89], [38.44, -122.71]] as const) expect(name(lat, lng)).toBe('SF Bay Area');
    for (const [lat, lng] of [[40.78, -73.97], [40.65, -73.95], [40.85, -73.87], [40.58, -74.15]] as const) expect(name(lat, lng)).toBe('New York City');
    expect(name(34.05, -118.24)).toBeUndefined();
    expect(utcOffset('America/New_York', new Date('2026-01-15T12:00:30Z'))).toBe(-300);
    expect(utcOffset('America/Los_Angeles', new Date('2026-07-15T12:00:00Z'))).toBe(-420);
  });
});

describe('the API', () => {
  const place = { id: 'ChIJtest12345', displayName: { text: 'Dal House' }, location: { latitude: 40.71, longitude: -74 }, websiteUri: 'https://r.test/', delivery: true, utcOffsetMinutes: -300, regularOpeningHours: { periods: [{ open: { day: 0, hour: 0, minute: 0 } }] } };
  const setup = async (answers: unknown[]) => {
    const google = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => Response.json(answers.shift() ?? {}));
    const store = new RestaurantStore({ folder: await mkdtemp(join(tmpdir(), 'menus-')), readsPerDay: 5, read: async (s) => toMenu({ ...extraction(item('Dal')), restaurant: { ...nobody, name: 'Dal' } }, s), createDownloader: () => async (url) => ({ url, type: 'text/html', body: Buffer.from('Dal $9.50') }) });
    return { google, app: createApp({ places: new Places('key', google as typeof fetch), store }) };
  };

  it('finds restaurants, reads a menu and includes it next time', async () => {
    const closed = { ...place, id: 'ChIJclosed123', businessStatus: 'CLOSED_PERMANENTLY' };
    const { app, google } = await setup([{ places: [place, closed] }, { websiteUri: 'https://r.test/', location: place.location }, { places: [place] }]);
    const search = async () => ((await (await app.request('/api/restaurants?lat=40.7&lng=-74')).json()) as { restaurants: Restaurant[] }).restaurants;
    const [first, ...others] = await search();
    expect(others).toEqual([]);
    expect(first).toMatchObject({ name: 'Dal House', miles: 0.7, live: { menu: 'unread' }, delivery: {} });
    expect(JSON.parse(String(google.mock.calls[0]![1]!.body))).toMatchObject({ rankPreference: 'DISTANCE', locationRestriction: { circle: { center: { latitude: 40.7, longitude: -74 } } } });
    expect((await app.request('/api/restaurants/ChIJtest12345/menu', { method: 'POST' })).status).toBe(200);
    expect((await search())[0]).toMatchObject({ live: { menu: 'ready' }, menu: [{ name: 'Dal' }] });
    // Our own record is enough without Google, and holds nothing Google told us.
    const saved = (await (await app.request('/api/saved?ids=ChIJtest12345,ChIJunknown99')).json()) as { restaurants: Restaurant[] };
    expect(saved.restaurants).toMatchObject([{ name: 'Dal', menu: [{ name: 'Dal' }] }]);
    expect(saved.restaurants[0]!.miles).toBeUndefined();
    expect(google).toHaveBeenCalledTimes(3);
  });
  it('explains bad requests', async () => {
    const { app } = await setup([{}]);
    expect((await app.request('/api/restaurants')).status).toBe(400);
    expect((await app.request('/api/restaurants?near=Nowhere')).status).toBe(404);
    const outside = await app.request('/api/restaurants?lat=51.5&lng=-0.12'); // London
    expect(outside.status).toBe(422);
    expect(((await outside.json()) as { error: string }).error).toContain('SF Bay Area and New York City');
    const form = new FormData();
    form.set('link', 'http://169.254.169.254/');
    expect((await app.request('/api/menu', { method: 'POST', body: form })).status).toBe(400);
  });
});
