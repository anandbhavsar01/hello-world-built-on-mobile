import Anthropic from '@anthropic-ai/sdk';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createApp } from './app.ts';
import { createDownloader } from './download.ts';
import { Menus } from './menus.ts';
import { Places } from './places.ts';
import { createMenuReader } from './readMenu.ts';

const googleKey = process.env.GOOGLE_MAPS_API_KEY;
const readsPerDay = Number(process.env.MENU_READS_PER_DAY || 50);
if (!Number.isFinite(readsPerDay)) throw new Error('MENU_READS_PER_DAY must be a number');
if (!googleKey) console.warn('GOOGLE_MAPS_API_KEY is not set, so the app will show sample restaurants. See .env.example.');

const menus = new Menus({
  folder: 'data/menus',
  readsPerDay,
  // Created on first use, so the app still starts without a sign-in.
  read: (() => {
    let reader: ReturnType<typeof createMenuReader> | undefined;
    return (sources) => (reader ??= createMenuReader(new Anthropic()))(sources);
  })(),
  createDownloader,
});

const places = googleKey ? new Places(googleKey) : undefined;
if (places) {
  // Looks once an hour for menus last checked a month ago. What is due depends on
  // saved dates, so nothing is missed if the server was off for a while.
  const refresh = async () => {
    const { checked, failed } = await menus.refreshDue((id) => places.website(id));
    if (checked || failed) console.log(`Menu refresh: ${checked} checked, ${failed} failed`);
  };
  setInterval(() => refresh().catch(console.error), 60 * 60 * 1000);
  refresh().catch(console.error);
}

const app = createApp({ menus, ...(places ? { places } : {}) });
app.use('/*', serveStatic({ root: './dist' }));

serve({ fetch: app.fetch, port: Number(process.env.PORT || 8787) }, ({ port }) => console.log(`Food Finder: http://localhost:${port}`));
