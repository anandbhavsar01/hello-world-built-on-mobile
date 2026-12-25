import { SAXParser } from 'parse5-sax-parser';
import type { Partner } from '../src/domain/types.ts';
import { webUrl, type Download, type Downloader } from './download.ts';

/** Something a menu can be read from: page text (or JSON from an API), a PDF or a picture. */
export type Source =
  | { kind: 'text'; url: string; text: string }
  | { kind: 'pdf'; url: string; data: Buffer }
  | { kind: 'image'; url: string; type: ImageType; data: Buffer };

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];
export const isImageType = (type: string): type is ImageType => (IMAGE_TYPES as readonly string[]).includes(type);

const MAX_DOWNLOADS = 8;
const MAX_IMAGE = 5 * 1024 * 1024;

const MENU = /menu|men[uú]|carta|\bcarte\b|speisekarte|card[aá]pio|メニュー|菜单|菜單/i;
const MEAL = /\b(food|eat|breakfast|brunch|lunch|dinner|dessert|drinks|order)\b/i;
const ABOUT = /\b(hours|contact|locations?|visit|find us)\b/i;
const CONTACT = /\b(hours|open|mon(day)?|closed|call|phone|tel)\b|\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}/i;
const PRICE = /[$€£¥₹]\s?\d|\d+[.,]\d{2}\b/;

/** A restaurant's own page on a delivery app, as opposed to a link to the app itself. */
const PARTNER_PAGES: Record<Partner, RegExp> = {
  doordash: /^https:\/\/(www\.)?doordash\.com\/([a-z]{2}(-[A-Z]{2})?\/)?store\/[^/]+/,
  ubereats: /^https:\/\/(www\.)?ubereats\.com\/([a-z]{2}(-[a-z]{2})?\/)?store\/[^/]+/,
  grubhub: /^https:\/\/(www\.)?grubhub\.com\/restaurant\/[^/]+/,
};

export interface Collected {
  sources: Source[];
  partnerLinks: Partial<Record<Partner, string>>;
}

export interface Page {
  text: string;
  links: { url: string; score: number }[];
  images: string[];
  partnerLinks: Partial<Record<Partner, string>>;
}

const BLOCK = new Set(['p', 'div', 'li', 'tr', 'br', 'section', 'article', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'dt', 'dd', 'td', 'th']);

/** Reads a page in one pass without building a tree, so odd or hostile markup stays cheap. */
export function parsePage(html: string, base: string): Page {
  const text: string[] = [];
  const links = new Map<string, number>();
  const images = new Set<string>();
  const partnerLinks: Page['partnerLinks'] = {};
  let skip = ''; // Inside <script> or <style>.
  let structured = false; // Inside JSON-LD, where some sites publish the menu itself.
  let link: { url: string; label: string } | undefined;

  const closeLink = () => {
    if (!link) return;
    const target = new URL(link.url);
    const partner = (Object.keys(PARTNER_PAGES) as Partner[]).find((p) => PARTNER_PAGES[p].test(link!.url));
    if (partner) partnerLinks[partner] ??= target.origin + target.pathname;
    if (/(^|\.)(doordash|ubereats|grubhub)\.com$/.test(target.hostname)) {
      link = undefined; // Theirs to show, not ours to read.
      return;
    }
    const path = decodeURIComponentSafe(target.pathname);
    const score = (MENU.test(link.label) ? 3 : 0) + (MENU.test(path) ? 2 : 0) + (MEAL.test(link.label) || MEAL.test(path) ? 1 : 0) + (ABOUT.test(link.label) ? 0.5 : 0);
    if (score) links.set(link.url, Math.max(score, links.get(link.url) ?? 0));
    link = undefined;
  };

  const parser = new SAXParser();
  parser.on('startTag', ({ tagName, attrs, selfClosing }) => {
    const attr = (name: string) => attrs.find((a) => a.name === name)?.value ?? '';
    if (BLOCK.has(tagName)) text.push('\n');
    if ((tagName === 'script' || tagName === 'style') && !selfClosing) {
      skip = tagName;
      structured = attr('type').toLowerCase() === 'application/ld+json';
    } else if (tagName === 'a') {
      closeLink();
      const url = attr('href').startsWith('#') ? undefined : webUrl(attr('href'), base);
      if (url) link = { url: url.href, label: `${attr('title')} ${attr('aria-label')}` };
    } else if (tagName === 'img') {
      const src = attr('src') || attr('data-src');
      const url = src ? webUrl(src, base) : undefined;
      if (url && MENU.test(`${attr('alt')} ${decodeURIComponentSafe(url.pathname)}`)) images.add(url.href);
      if (attr('alt')) text.push(` [${attr('alt')}] `); // Diet icons often live only in alt text.
      if (link) link.label += ` ${attr('alt')}`;
    }
  });
  parser.on('endTag', ({ tagName }) => {
    if (tagName === skip) skip = '';
    if (tagName === 'a') closeLink();
    if (BLOCK.has(tagName)) text.push('\n');
  });
  parser.on('text', ({ text: t }) => {
    if (skip && !(structured && /menu|openingHours|telephone/i.test(t))) return;
    text.push(t);
    if (link) link.label += t;
  });
  parser.end(html);
  closeLink();

  return {
    text: text.join('').replace(/[^\S\n]+/g, ' ').replace(/ ?\n[\s]*/g, '\n').trim(),
    links: [...links].map(([url, score]) => ({ url, score })),
    images: [...images],
    partnerLinks,
  };
}

function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function fileSource({ url, type, body }: Download): Source | undefined {
  if (type === 'application/pdf' || body.subarray(0, 5).toString('latin1') === '%PDF-') return { kind: 'pdf', url, data: body };
  if (isImageType(type)) return body.length <= MAX_IMAGE ? { kind: 'image', url, type, data: body } : undefined;
  if (type === 'application/json' || type.endsWith('+json') || type === 'text/plain') return { kind: 'text', url, text: body.toString('utf8') };
  return undefined;
}

/**
 * Starts from a restaurant's site and follows the links that look most like menus,
 * whether they lead to pages, PDFs, pictures or JSON. The model decides what is
 * really a menu; this only decides what is worth showing it. Pages with hours and
 * contact details come along, but are not worth a reading on their own.
 */
export async function collectSources(start: string, download: Downloader): Promise<Collected> {
  const sources: Source[] = [];
  const about: Source[] = [];
  const partnerLinks: Collected['partnerLinks'] = {};
  const queue = [{ url: start, score: Infinity }];
  const seen = new Set<string>([webUrl(start)?.href ?? start]);
  const add = (url: string, score: number) => {
    if (seen.has(url)) return;
    seen.add(url);
    queue.push({ url, score });
  };

  for (let n = 0; n < MAX_DOWNLOADS && queue.length; n++) {
    queue.sort((a, b) => b.score - a.score);
    const next = queue.shift()!;
    const file = await download(next.url);
    if (!file) continue;
    if (file.type !== 'text/html' && file.type !== 'application/xhtml+xml') {
      const source = fileSource(file);
      if (source) sources.push(source);
      continue;
    }
    const page = parsePage(file.body.toString('utf8'), file.url);
    for (const [partner, url] of Object.entries(page.partnerLinks)) partnerLinks[partner as Partner] ??= url;
    // A page with neither prices nor the word "menu" is not worth paying to read.
    if (page.text && (PRICE.test(page.text) || (next.url !== start && MENU.test(page.text)))) {
      sources.push({ kind: 'text', url: file.url, text: page.text });
    } else if (CONTACT.test(page.text)) {
      about.push({ kind: 'text', url: file.url, text: page.text });
    }
    for (const link of page.links) add(link.url, link.score);
    for (const image of page.images) add(image, 3);
  }
  return { sources: sources.length ? [...sources, ...about] : [], partnerLinks };
}
