import { lookup } from 'node:dns';
import ipaddr from 'ipaddr.js';
import robotsParser from 'robots-parser';
import { Agent, fetch } from 'undici';

/*
 * Fetches pages this server was pointed at by strangers. It only reaches public
 * addresses, so a link cannot be used to read things on the private network.
 */

const AGENT_NAME = 'FoodFinderBot';
const USER_AGENT = `${AGENT_NAME}/0.1`;
const MAX_BYTES = 12 * 1024 * 1024;

export interface Download {
  url: string;
  type: string;
  body: Buffer;
}
export type Downloader = (url: string) => Promise<Download | undefined>;

export const isPublicAddress = (ip: string) => ipaddr.isValid(ip) && ipaddr.process(ip).range() === 'unicast';

/** Checked at connection time, so a name cannot change its address after the check. */
const publicOnly = new Agent({
  connect: {
    lookup: (host, options, done) =>
      lookup(host, { ...options, all: true }, (error, found) => {
        const safe = error ? [] : found.filter((a) => isPublicAddress(a.address));
        if (!safe.length) return done(error ?? Object.assign(new Error(`${host} has no public address`), { code: 'EACCES' }), '', 4);
        if (options.all) return (done as unknown as (e: null, a: typeof safe) => void)(null, safe);
        done(null, safe[0]!.address, safe[0]!.family);
      }),
  },
});

export function webUrl(value: string, base?: string): URL | undefined {
  const url = URL.parse(value, base);
  if (!url || !/^https?:$/.test(url.protocol) || url.port || url.username) return undefined;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (ipaddr.isValid(host) && !isPublicAddress(host)) return undefined; // Bare IPs skip the lookup above.
  url.hash = '';
  return url;
}

async function get(address: string): Promise<(Download & { ok: boolean }) | undefined> {
  let url = webUrl(address);
  const signal = AbortSignal.timeout(20_000);
  for (let hop = 0; url && hop < 6; hop++) {
    const res = await fetch(url, { dispatcher: publicOnly, redirect: 'manual', signal, headers: { 'User-Agent': USER_AGENT } });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (next) {
      await res.body?.cancel();
      url = webUrl(next, url.href);
      continue;
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res.body ?? []) {
      size += chunk.byteLength;
      if (size > MAX_BYTES) return undefined; // Leaving the loop closes the connection.
      chunks.push(chunk);
    }
    const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    return { ok: res.ok, url: url.href, type, body: Buffer.concat(chunks) };
  }
  return undefined;
}

/** A downloader for one menu. It follows robots.txt and returns nothing for pages it cannot have. */
export function createDownloader(): Downloader {
  const rules = new Map<string, Promise<ReturnType<typeof robotsParser>>>();
  const rulesFor = (origin: string) => {
    const known = rules.get(origin);
    if (known) return known;
    const address = `${origin}/robots.txt`;
    const loading = get(address)
      .catch(() => undefined)
      .then((r) => robotsParser(address, r?.ok ? r.body.toString('utf8') : ''));
    rules.set(origin, loading);
    return loading;
  };
  return async (address) => {
    const url = webUrl(address);
    if (!url || (await rulesFor(url.origin)).isAllowed(url.href, AGENT_NAME) === false) return undefined;
    try {
      const page = await get(url.href);
      return page?.ok ? page : undefined;
    } catch {
      return undefined; // Unreachable site.
    }
  };
}
