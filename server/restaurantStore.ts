import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ReadMenu } from '../src/domain/types.ts';
import type { Downloader } from './download.ts';
import type { MenuReader } from './readMenu.ts';
import { collectSources, type Collected, type Source } from './sources.ts';

const DAY = 24 * 60 * 60 * 1000;
const RECHECK = 30 * DAY;
const RECHECK_AFTER_MISS = 3 * DAY; // The site was down, or had no menu we could find.

export class DailyLimitError extends Error {}

/** What Google tells us about a place when we are about to read its site. */
export interface Site {
  website?: string;
  region?: string;
}
export type FindSite = (placeId: string) => Promise<Site>;

export interface StoreOptions {
  folder: string;
  readsPerDay: number;
  read: MenuReader;
  createDownloader: () => Downloader;
  now?: () => number;
}

/**
 * One restaurant: its menu, name, phone, address, hours and delivery app pages.
 * All of it comes from the restaurant's own site. Google's terms only let us keep
 * the place ID, which names the file.
 */
export interface RestaurantRecord extends ReadMenu {
  /** Name of our region it is in. */
  region?: string;
  /** Of the pages the menu came from, to tell whether they changed. */
  fingerprint: string;
  checkAfter: number;
}

/**
 * Every restaurant we have read, kept for good. Records are served from disk
 * however old they are, and `refreshDue` brings them up to date in the background.
 */
export class RestaurantStore {
  readonly #options: StoreOptions;
  readonly #now: () => number;
  readonly #running = new Map<string, Promise<RestaurantRecord>>();
  #refreshing = false;
  #day = -1;
  #reads = 0;
  constructor(options: StoreOptions) {
    this.#options = options;
    this.#now = options.now ?? Date.now;
  }

  static validId(placeId: string): boolean {
    return /^[\w-]{8,250}$/.test(placeId);
  }

  #file(placeId: string): string {
    if (!RestaurantStore.validId(placeId)) throw new Error('Bad place ID');
    return join(this.#options.folder, `${placeId}.json`);
  }

  /** The saved record, which has no items if the restaurant's site had no menu. */
  async saved(placeId: string): Promise<RestaurantRecord | undefined> {
    try {
      return JSON.parse(await readFile(this.#file(placeId), 'utf8')) as RestaurantRecord;
    } catch {
      return undefined; // Not read yet.
    }
  }

  async #save(placeId: string, record: RestaurantRecord): Promise<void> {
    await mkdir(this.#options.folder, { recursive: true });
    const file = this.#file(placeId);
    await writeFile(`${file}.new`, JSON.stringify(record));
    await rename(`${file}.new`, file); // Never leaves half a record behind.
  }

  /** The saved record, or a first reading of the restaurant's site. */
  async get(placeId: string, findSite: FindSite): Promise<RestaurantRecord> {
    return (await this.saved(placeId)) ?? this.#check(placeId, findSite);
  }

  /** Two people asking at once share one reading. */
  #check(placeId: string, findSite: FindSite): Promise<RestaurantRecord> {
    const running = this.#running.get(placeId);
    if (running) return running;
    const work = this.#checkNow(placeId, findSite).finally(() => this.#running.delete(placeId));
    this.#running.set(placeId, work);
    return work;
  }

  async #checkNow(placeId: string, findSite: FindSite): Promise<RestaurantRecord> {
    const old = await this.saved(placeId);
    const { website, region } = await findSite(placeId);
    const { sources, partnerLinks }: Collected = website ? await collectSources(website, this.#options.createDownloader()) : { sources: [], partnerLinks: {} };
    const fingerprint = fingerprintOf(sources);

    let read: ReadMenu;
    if (old?.items.length && fingerprint === old.fingerprint) read = { ...old, readAt: new Date(this.#now()).toISOString() }; // Same pages, so no need to pay again.
    else read = await this.fromSources(sources);

    const found = read.items.length > 0;
    const next: RestaurantRecord =
      !found && old?.items.length
        ? { ...old, checkAfter: this.#now() + RECHECK_AFTER_MISS } // Keep the menu we have over nothing.
        : {
            ...read,
            profile: { ...read.profile, partnerLinks },
            ...(region ? { region } : {}),
            fingerprint,
            checkAfter: this.#now() + (found ? RECHECK : RECHECK_AFTER_MISS),
          };
    await this.#save(placeId, next);
    return next;
  }

  /**
   * Checks every restaurant that is due, one at a time. It stops at half the
   * daily limit so people looking up new restaurants still can.
   */
  async refreshDue(findSite: FindSite): Promise<{ checked: number; failed: number }> {
    const result = { checked: 0, failed: 0 };
    if (this.#refreshing) return result;
    this.#refreshing = true;
    try {
      const files = await readdir(this.#options.folder).catch(() => []);
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        if (this.#readsToday() >= this.#options.readsPerDay / 2) break;
        const placeId = file.slice(0, -'.json'.length);
        const saved = await this.saved(placeId);
        if (!saved || saved.checkAfter > this.#now()) continue;
        try {
          await this.#check(placeId, findSite);
          result.checked++;
        } catch (error) {
          if (error instanceof DailyLimitError) break;
          console.error(`Could not refresh ${placeId}:`, error);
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
    const { sources, partnerLinks } = await collectSources(url, this.#options.createDownloader());
    const read = await this.fromSources(sources);
    return { ...read, profile: { ...read.profile, partnerLinks } };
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
