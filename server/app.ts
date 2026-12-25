import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import Anthropic from '@anthropic-ai/sdk';
import { REGIONS, regionAt, regionNames, utcOffset } from '../src/domain/regions.ts';
import { withMenu, type Restaurant } from '../src/domain/types.ts';
import { webUrl } from './download.ts';
import { PlacesError, type Places } from './places.ts';
import { DailyLimitError, RestaurantStore, type RestaurantRecord } from './restaurantStore.ts';
import { isImageType, type Source } from './sources.ts';

const MAX_FILES = 8;

export function createApp({ places, store }: { places?: Places; store: RestaurantStore }): Hono {
  const app = new Hono();
  const problem = (message: string) => ({ error: message });

  app.onError((error, c) => {
    if (error instanceof DailyLimitError) return c.json(problem('Today’s limit for reading new menus is used up. Menus already read still work.'), 429);
    console.error(error);
    if (error instanceof PlacesError) return c.json(problem('Google could not search for restaurants. Check the server’s Google key and its log.'), 502);
    if (error instanceof Anthropic.AuthenticationError || (error instanceof Anthropic.AnthropicError && !(error instanceof Anthropic.APIError))) {
      return c.json(problem('The menu reader is not signed in. Check the server’s Anthropic key.'), 502);
    }
    if (error instanceof Anthropic.RateLimitError) return c.json(problem('The menu reader is busy. Try again in a minute.'), 503);
    return c.json(problem('That menu could not be read. Try again, or add a photo of it.'), 500);
  });

  app.get('/api/status', (c) => c.json({ live: Boolean(places) }));

  app.get('/api/restaurants', async (c) => {
    if (!places) return c.json(problem('This server has no Google key.'), 503);
    const near = c.req.query('near')?.trim().slice(0, 200);
    const query = (c.req.query('q') ?? '').trim().slice(0, 100);
    let origin = { latitude: Number(c.req.query('lat') || NaN), longitude: Number(c.req.query('lng') || NaN) };
    let label = '';
    if (near) {
      const found = await places.locate(near);
      if (!found) return c.json(problem(`Google doesn’t know a place called “${near}”.`), 404);
      origin = found.location;
      label = found.label;
    }
    if (!(Math.abs(origin.latitude) <= 90 && Math.abs(origin.longitude) <= 180)) return c.json(problem('Send a location.'), 400);
    if (!regionAt(origin)) return c.json(problem(`We’re only in the ${regionNames()} so far. Try an address there.`), 422);
    const found = await places.restaurants(origin, query);
    const restaurants = await Promise.all(
      found.map(async (r) => {
        const menu = RestaurantStore.validId(r.id) ? await store.saved(r.id) : undefined;
        return menu ? withMenu(r, menu) : r;
      }),
    );
    return c.json({ origin, label, restaurants });
  });

  // Restaurants from our own records, for orders and links to places outside the current search.
  app.get('/api/saved', async (c) => {
    const ids = [...new Set((c.req.query('ids') ?? '').split(','))].filter(RestaurantStore.validId).slice(0, 50);
    const records = await Promise.all(ids.map(async (id) => ({ id, record: await store.saved(id) })));
    return c.json({ restaurants: records.flatMap(({ id, record }) => (record?.profile?.name ? [fromRecord(id, record.profile.name, record)] : [])) });
  });

  // The site comes from Google, not from the caller, because everyone shares the saved result.
  app.post('/api/restaurants/:id/menu', async (c) => {
    const id = c.req.param('id');
    if (!places) return c.json(problem('This server has no Google key.'), 503);
    if (!RestaurantStore.validId(id)) return c.json(problem('Unknown restaurant.'), 400);
    return c.json(await store.get(id, (place) => places.site(place)));
  });

  // Menus people add themselves go back to them only, and are not saved for others.
  app.post('/api/menu', bodyLimit({ maxSize: 24 * 1024 * 1024, onError: (c) => c.json(problem('Those files are too large. Send up to 24 MB.'), 413) }), async (c) => {
    const form = await c.req.formData().catch(() => undefined);
    const link = form?.get('link');
    if (typeof link === 'string' && link.trim()) {
      const url = webUrl(/^https?:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`);
      if (!url) return c.json(problem('That is not a web address.'), 400);
      return c.json(await store.fromLink(url.href));
    }
    const files = (form?.getAll('file') ?? []).filter((f) => f instanceof File);
    if (!files.length || files.length > MAX_FILES) return c.json(problem(`Send a link, or 1 to ${MAX_FILES} photos or PDFs.`), 400);
    const sources: Source[] = [];
    for (const file of files) {
      const data = Buffer.from(await file.arrayBuffer());
      if (isImageType(file.type)) sources.push({ kind: 'image', url: '', type: file.type, data });
      else if (file.type === 'application/pdf') sources.push({ kind: 'pdf', url: '', data });
      else return c.json(problem('Only photos (JPEG, PNG, WebP, GIF) and PDFs work.'), 415);
    }
    return c.json(await store.fromSources(sources));
  });

  return app;
}

function fromRecord(id: string, name: string, record: RestaurantRecord): Restaurant {
  const region = REGIONS.find((r) => r.name === record.region);
  const blank: Restaurant = {
    id, name, cuisine: 'Restaurant', address: '', phone: '', kitchen: 'any', pickup: true, partners: ['doordash', 'ubereats', 'grubhub'], menu: [],
    ...(region ? { utcOffsetMinutes: utcOffset(region.timeZone, new Date()) } : {}),
    live: { menu: 'none', menuSources: [], ...(record.sources[0] ? { website: new URL(record.sources[0]).origin } : {}) },
  };
  return withMenu(blank, record);
}
