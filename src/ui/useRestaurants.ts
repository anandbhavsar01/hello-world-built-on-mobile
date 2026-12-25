import { useCallback, useEffect, useRef, useState } from 'react';
import { findRestaurants, isLive, readFiles, readLink, readMenuOf, type Near } from '../data/api';
import { restaurants as samples } from '../data/restaurants';
import { withMenu, type ReadMenu, type Restaurant } from '../domain/types';

export interface RestaurantData {
  mode: 'starting' | 'sample' | 'live';
  restaurants: Restaurant[];
  /** Where the results are for, once a search has worked. */
  place?: string;
  busy: boolean;
  error?: string;
  /** Menus being read right now, and what went wrong with others, by restaurant ID. */
  reading: ReadonlySet<string>;
  readErrors: Readonly<Record<string, string>>;
  locate: () => void;
  goTo: (text: string) => void;
  /** Asks Google for more places nearby that match, and adds them. */
  findMore: (query: string) => void;
  readMenus: (ids: string[]) => void;
  addMenu: (id: string, from: { link: string } | { files: File[] }) => Promise<void>;
}

const PLACE_KEY = 'food-finder:near';
const MENUS_KEY = 'food-finder:menus';

function stored<T>(key: string): T | undefined {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? undefined;
  } catch {
    return undefined;
  }
}
function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Works for this visit only.
  }
}

const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');

export function useRestaurants(): RestaurantData {
  const [mode, setMode] = useState<RestaurantData['mode']>('starting');
  const [found, setFound] = useState<Restaurant[]>([]);
  const [near, setNear] = useState<{ latitude: number; longitude: number }>();
  const [place, setPlace] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [reading, setReading] = useState<ReadonlySet<string>>(new Set());
  const [readErrors, setReadErrors] = useState<Record<string, string>>({});
  const latest = useRef(0);

  const search = useCallback(async (where: Near, query = '') => {
    const turn = ++latest.current;
    setBusy(true);
    setError(undefined);
    try {
      const result = await findRestaurants(where, query);
      if (turn !== latest.current) return; // A newer search has taken over.
      // Menus this person added themselves win over what the server has.
      const own = stored<Record<string, ReadMenu>>(MENUS_KEY) ?? {};
      const fresh = result.restaurants.map((r) => (own[r.id] ? withMenu(r, own[r.id]!) : r));
      setFound((old) => (query ? [...old, ...fresh.filter((r) => !old.some((o) => o.id === r.id))] : fresh));
      setNear(result.origin);
      if (!query) {
        const label = result.label || 'your location';
        setPlace(label);
        store(PLACE_KEY, result.label ? { text: result.label } : result.origin);
      }
    } catch (e) {
      if (turn === latest.current) setError(message(e));
    } finally {
      if (turn === latest.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    void isLive().then((live) => {
      setMode(live ? 'live' : 'sample');
      const last = live ? stored<Near>(PLACE_KEY) : undefined;
      if (last) void search(last);
    });
  }, [search]);

  const locate = useCallback(() => {
    setError(undefined);
    if (!('geolocation' in navigator)) return setError('This browser can’t share a location. Type an address instead.');
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => void search({ latitude: coords.latitude, longitude: coords.longitude }),
      () => {
        setBusy(false);
        setError('Your location isn’t available. Allow it in your browser, or type an address instead.');
      },
      { timeout: 15_000, maximumAge: 60_000 },
    );
  }, [search]);

  const readMenus = useCallback((ids: string[]) => {
    setReading((r) => new Set([...r, ...ids]));
    setReadErrors((all) => Object.fromEntries(Object.entries(all).filter(([id]) => !ids.includes(id))));
    const waiting = [...ids];
    const worker = async () => {
      for (let id = waiting.shift(); id; id = waiting.shift()) {
        const current = id;
        try {
          const menu = await readMenuOf(current);
          setFound((all) => all.map((r) => (r.id === current ? withMenu(r, menu) : r)));
        } catch (e) {
          setReadErrors((all) => ({ ...all, [current]: message(e) }));
        } finally {
          setReading((r) => new Set([...r].filter((x) => x !== current)));
        }
      }
    };
    void worker();
    void worker();
  }, []);

  const addMenu = useCallback(async (id: string, from: { link: string } | { files: File[] }) => {
    const menu = 'link' in from ? await readLink(from.link) : await readFiles(from.files);
    if (!menu.items.length) throw new Error('No dishes found there. Try a clearer photo, or a link straight to the menu.');
    store(MENUS_KEY, { ...stored<Record<string, ReadMenu>>(MENUS_KEY), [id]: menu });
    setFound((all) => all.map((r) => (r.id === id ? withMenu(r, menu) : r)));
  }, []);

  return {
    mode,
    restaurants: mode === 'sample' ? samples : found,
    ...(place ? { place } : {}),
    busy,
    ...(error ? { error } : {}),
    reading,
    readErrors,
    locate,
    goTo: (text) => void search({ text }),
    findMore: (query) => near && void search(near, query),
    readMenus,
    addMenu,
  };
}
