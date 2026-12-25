import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ReadMenu } from '../src/domain/types.ts';
import type { Downloader } from './download.ts';
import type { MenuReader } from './readMenu.ts';
import { collectSources, type Source } from './sources.ts';

const DAY = 24 * 60 * 60 * 1000;
const RECHECK = 30 * DAY;
const RECHECK_AFTER_MISS = 3 * DAY; // The site was down, or had no menu we could find.

export class DailyLimitError extends Error {}

export interface MenusOptions {
  folder: string;
  readsPerDay: number;
  read: MenuReader;
  createDownloader: () => Downloader;
  now?: () => number;
}

/** One file per restaurant. It holds nothing from Google except the place ID in its name. */
interface Saved {
  menu: ReadMenu;
  /** Of the pages the menu came from, to tell whether they changed. */
  fingerprint: string;
  checkAfter: number;
}

/**
 * Every restaurant's menu, read once and then kept. Menus are served from disk
 * however old they are, and `refreshDue` brings them up to date in the background.
 */
export class Menus {
  readonly #options: MenusOptions;
  readonly #now: () => number;
  readonly #running = new Map<string, Promise<ReadMenu>>();
  #refreshing = false;
  #day = -1;
  #reads = 0;
  constructor(options: MenusOptions) {
    this.#options = options;
    this.#now = options.now ?? Date.now;
  }

  static validId(placeId: string): boolean {
    return /^[\w-]{8,250}$/.test(placeId);
  }

  #file(placeId: string): string {
    if (!Menus.validId(placeId)) throw new Error('Bad place ID');
    return join(this.#options.folder, `${placeId}.json`);
  }

  async #load(placeId: string): Promise<Saved | undefined> {
    try {
      return JSON.parse(await readFile(this.#file(placeId), 'utf8')) as Saved;
    } catch {
      return undefined; // Not read yet.
    }
  }

  async #save(placeId: string, saved: Saved): Promise<void> {
    await mkdir(this.#options.folder, { recursive: true });
    const file = this.#file(placeId);
    await writeFile(`${file}.new`, JSON.stringify(saved));
    await rename(`${file}.new`, file); // Never leaves half a menu behind.
  }

  /** The saved menu, which has no items if the restaurant's site had none. */
  async saved(placeId: string): Promise<ReadMenu | undefined> {
    return (await this.#load(placeId))?.menu;
  }

  /** The saved menu, or a first reading of the restaurant's site. */
  async forPlace(placeId: string, website: () => Promise<string | undefined>): Promise<ReadMenu> {
    return (await this.saved(placeId)) ?? this.#check(placeId, website);
  }

  /** Two people asking at once share one reading. */
  #check(placeId: string, website: () => Promise<string | undefined>): Promise<ReadMenu> {
    const running = this.#running.get(placeId);
    if (running) return running;
    const work = this.#checkNow(placeId, website).finally(() => this.#running.delete(placeId));
    this.#running.set(placeId, work);
    return work;
  }

  async #checkNow(placeId: string, website: () => Promise<string | undefined>): Promise<ReadMenu> {
    const old = await this.#load(placeId);
    const url = await website();
    const sources = url ? await collectSources(url, this.#options.createDownloader()) : [];
    const fingerprint = fingerprintOf(sources);
    const readAt = new Date(this.#now()).toISOString();

    let menu: ReadMenu;
    if (old?.menu.items.length && fingerprint === old.fingerprint) menu = { ...old.menu, readAt }; // Same pages, so no need to pay again.
    else menu = await this.fromSources(sources);

    const found = menu.items.length > 0;
    const next: Saved =
      !found && old?.menu.items.length
        ? { ...old, checkAfter: this.#now() + RECHECK_AFTER_MISS } // Keep the menu we have over nothing.
        : { menu, fingerprint, checkAfter: this.#now() + (found ? RECHECK : RECHECK_AFTER_MISS) };
    await this.#save(placeId, next);
    return next.menu;
  }

  /**
   * Checks every restaurant whose menu is due, one at a time. It stops at half the
   * daily limit so people looking up new restaurants still can.
   */
  async refreshDue(website: (placeId: string) => Promise<string | undefined>): Promise<{ checked: number; failed: number }> {
    const result = { checked: 0, failed: 0 };
    if (this.#refreshing) return result;
    this.#refreshing = true;
    try {
      const files = await readdir(this.#options.folder).catch(() => []);
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        if (this.#readsToday() >= this.#options.readsPerDay / 2) break;
        const placeId = file.slice(0, -'.json'.length);
        const saved = await this.#load(placeId);
        if (!saved || saved.checkAfter > this.#now()) continue;
        try {
          await this.#check(placeId, () => website(placeId));
          result.checked++;
        } catch (error) {
          if (error instanceof DailyLimitError) break;
          console.error(`Could not refresh the menu of ${placeId}:`, error);
          await this.#save(placeId, { ...saved, checkAfter: this.#now() + RECHECK_AFTER_MISS });
          result.failed++;
        }
      }
    } finally {
      this.#refreshing = false;
    }
    return result;
  }

  async fromLink(url: string): Promise<ReadMenu> {
    return this.fromSources(await collectSources(url, this.#options.createDownloader()));
  }

  async fromSources(sources: Source[]): Promise<ReadMenu> {
    if (!sources.length) return { items: [], sources: [], readAt: new Date(this.#now()).toISOString() };
    if (this.#readsToday() >= this.#options.readsPerDay) throw new DailyLimitError();
    this.#reads++;
    return this.#options.read(sources);
  }

  /** Counted in memory: restarting the server starts the day's count again. */
  #readsToday(): number {
    const today = Math.floor(this.#now() / DAY);
    if (today !== this.#day) [this.#day, this.#reads] = [today, 0];
    return this.#reads;
  }
}

function fingerprintOf(sources: Source[]): string {
  const hash = createHash('sha256');
  // Sorted, because pages can finish in another order next time.
  for (const s of [...sources].sort((a, b) => a.url.localeCompare(b.url))) hash.update(`\n${s.url}\n`).update(s.kind === 'text' ? s.text : s.data);
  return hash.digest('hex');
}
