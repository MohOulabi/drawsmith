// Takes the picture on each card of the examples gallery: the example's
// own page, built, in headless Chrome, its live part as it first shows,
// in light and in dark. A few examples are first put in the state their
// card is about (a box selected for the floating toolbar, say), and a
// whole app shows its cards, in the look its frame opens in for the mode.
// Each is written as WebP to public/gallery/<name>-<mode>.webp, and only
// when it differs from the file there, so a second run changes nothing.
// A whole app also gets <name>-<mode>-phone.webp: its frame as it first
// shows in a phone's window, which stands in for the frame at that width.
//
// The picture is made the same way every time: one window size and pixel
// scale, motion reduced, the page's fonts loaded, no caret, and each
// picture taken twice and kept only when both agree. The site's check
// takes every picture again the same way and holds it to the file, so a
// card's picture is always the example as it is.
//
//   bun run build && bun scripts/gallery-pictures.ts      (from site/)
//   bun scripts/gallery-pictures.ts --only themes,drawio

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Driver, openBrowser } from '@drawsmith/checks/browser';
import { needOf, waitInPage } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import { GALLERY, type GalleryEntry } from '../gallery/entries.ts';
import { serveSite } from './serve.ts';

const HERE = join(import.meta.dir, '..');
export const PICTURES = join(HERE, 'public/gallery');
/** The width of a picture, in pixels: about twice a card's. */
const WIDTH = 720;
/** A picture's shape, as the card shows it. */
const ASPECT = 10 / 16;
/** The tallest a picture of an example is, against its width: a longer
 *  stage is pictured from its top, so its card still reads. */
const TALLEST = 0.8;
/** The window every picture is taken in. */
export const PICTURE_SCREEN = {
  width: 1000,
  height: 900,
  scale: 1,
  mobile: false,
} as const;

/** The window a whole app's phone pictures are taken in: the phone
 *  width the site's check reads the gallery at. */
export const PHONE_SCREEN = {
  width: 390,
  height: 900,
  scale: 1,
  mobile: true,
} as const;

/** Which window a picture is taken in: `wide`, every card's, or `phone`,
 *  a whole app's frame at a phone's width. */
export type PictureSize = 'wide' | 'phone';

/** The pictures an entry has: a whole app has a phone pair too. */
export function pictureSizes(entry: GalleryEntry): PictureSize[] {
  return entry.app && !entry.app.page ? ['wide', 'phone'] : ['wide'];
}

/** The window an app that opens on a page of its own is pictured in,
 *  whole. */
const PAGE_SCREEN = {
  width: 1440,
  height: 900,
  scale: 1,
  mobile: false,
} as const;
/** The width of a whole app's picture, which its own page shows large. */
const APP_WIDTH = 1440;

/** What to do before a picture is taken, by the gallery's name: a press
 *  on the middle of a node, by its id. */
const PRESS: Record<string, string> = {
  'floating-parts': 'pay',
  'connected-copy': 'pay',
};

/** How long to let an example settle, by the gallery's name: text that
 *  arrives and runs that play are given time to finish. */
const SETTLE: Record<string, number> = { 'from-a-model': 4000 };

/** A WebP file's name for an entry and a mode. */
export function pictureFile(
  name: string,
  mode: 'light' | 'dark',
  size: PictureSize = 'wide'
): string {
  return `${name}-${mode}${size === 'phone' ? '-phone' : ''}.webp`;
}

/** The part of the page a picture shows, in the page's coordinates: the
 *  stage inside its border, or for a whole app its frame, cut to the
 *  card's shape from the top. */
const CLIP = `(() => {
  const app = document.querySelector('.gallery-stage .app-frame');
  const b = (app ?? document.querySelector('.gallery-stage')).getBoundingClientRect();
  const width = b.width - 4;
  const height = Math.min(b.height - 4, Math.round(width * (app ? ${ASPECT} : ${TALLEST})));
  return { x: scrollX + b.x + 2, y: scrollY + b.y + 2, width, height };
})()`;

/** The part the picture of an app on its own page shows: its window. */
const PAGE_CLIP = '({ x: 0, y: 0, width: innerWidth, height: innerHeight })';

/** The part a phone picture shows: the whole frame inside its border, as
 *  it first shows, so the picture covers the frame exactly. */
const PHONE_CLIP = `(() => {
  const b = document.querySelector('.gallery-stage .app-frame iframe').getBoundingClientRect();
  return { x: scrollX + b.x, y: scrollY + b.y, width: b.width, height: b.height };
})()`;

/** Takes one picture of an entry: its page opened at `origin`, in `mode`,
 *  as WebP bytes. The browser's window is set to `PICTURE_SCREEN`, or for
 *  a `phone` picture of a whole app to `PHONE_SCREEN`, where the frame is
 *  pictured whole, as it first shows, at the screen's double pixels. */
export async function takePicture(
  browser: Driver,
  origin: string,
  entry: GalleryEntry,
  mode: 'light' | 'dark',
  size: PictureSize = 'wide'
): Promise<Uint8Array> {
  const need = needOf(waitInPage(e => browser.evaluate(e)));
  const phone = size === 'phone';
  if (phone && (!entry.app || entry.app.page))
    throw new Error(`${entry.name}: only a framed app has phone pictures`);
  // An app that opens on a page of its own is pictured there, whole.
  const own = entry.app?.page ? entry.app : null;
  await browser.setScreen(
    own ? PAGE_SCREEN : phone ? PHONE_SCREEN : PICTURE_SCREEN
  );
  await browser.emulateMedia({ colorScheme: mode, reducedMotion: 'reduce' });
  await browser.goto(
    own
      ? `${origin}${own.path}${own.pictured ?? ''}`
      : `${origin}/examples/${entry.name}`
  );
  await need("document.readyState === 'complete'");
  if (own) {
    await need(
      "!!document.querySelector('svg') && [...document.querySelectorAll('[data-drawsmith-status]')].every(d => d.dataset.drawsmithStatus !== 'loading')",
      60_000
    );
  } else {
    await browser.evaluate(
      `(document.documentElement.classList.toggle('dark', ${mode === 'dark'}), document.documentElement.classList.toggle('light', ${mode === 'light'}), true)`
    );
    await browser.evaluate(
      "(document.querySelector('.gallery-stage').scrollIntoView({ block: 'center' }), true)"
    );
  }
  if (own) {
    // Its own page has drawn.
  } else if (entry.app) {
    // The frame loads once the page has and it is in view, and shows once
    // its page has drawn. The picture shows the poster's cards.
    await need(
      "document.querySelector('.gallery-stage .app-frame')?.dataset.appState === 'live'",
      60_000
    );
    // A card's picture shows the poster's cards; a phone picture leaves
    // the frame at its top, as a reader first sees it.
    await browser.evaluate(
      `(() => { const w = document.querySelector('.gallery-stage iframe').contentWindow; const d = w.document; const s = d.createElement('style'); s.textContent = '*{caret-color:transparent!important}'; d.head.append(s); const grid = d.querySelector('.grid'); w.scrollTo(0, grid && ${!phone} ? grid.getBoundingClientRect().top + w.scrollY - 24 : 0); return true; })()`
    );
    await browser.evaluate(
      "document.querySelector('.gallery-stage iframe').contentDocument.fonts.ready.then(() => true)"
    );
  } else {
    await need(
      "!!document.querySelector('.gallery-stage svg') && [...document.querySelectorAll('[data-drawsmith-status]')].every(d => d.dataset.drawsmithStatus !== 'loading')"
    );
  }
  await browser.evaluate(
    // The line that says how to use a framed app is the page's, not the
    // app's, and stays out of its picture.
    "(() => { const s = document.createElement('style'); s.textContent = '*{caret-color:transparent!important} .app-frame-hint{visibility:hidden!important}'; document.head.append(s); return document.fonts.ready.then(() => true); })()"
  );
  await Bun.sleep(SETTLE[entry.name] ?? 1500);
  // A stage taller than the window is pictured from its top: once it has
  // settled it is brought under the page's bar, so the part pictured is
  // inside the window whatever height it grew to.
  if (!entry.app)
    await browser.evaluate(
      "(() => { const r = document.querySelector('.gallery-stage').getBoundingClientRect(); if (r.height > innerHeight - 160) scrollTo(0, scrollY + r.top - 80); return true; })()"
    );
  const node = PRESS[entry.name];
  if (node) {
    const at = await browser.evaluate<{ x: number; y: number }>(
      `(() => { const r = document.querySelector('.gallery-stage [data-drawsmith-id="${node}"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`
    );
    await browser.mouse('move', at);
    if (entry.name === 'floating-parts') {
      await browser.mouse('down', at);
      await browser.mouse('up', at);
    }
    await Bun.sleep(600);
  }
  const shot = async () => {
    const clip = await browser.evaluate<{
      x: number;
      y: number;
      width: number;
      height: number;
    }>(own ? PAGE_CLIP : phone ? PHONE_CLIP : CLIP);
    const png = await browser.screenshot(clip, own ? 1 : 2);
    const width = phone ? 'img.width' : entry.app ? APP_WIDTH : WIDTH;
    const webp = await browser.evaluate<string>(
      `(async () => { const img = new Image(); img.src = 'data:image/png;base64,${Buffer.from(png).toString('base64')}'; await img.decode(); const c = document.createElement('canvas'); c.width = ${width}; c.height = Math.round(${width} * img.height / img.width); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/webp', 0.86).split(',')[1]; })()`
    );
    return Buffer.from(webp, 'base64');
  };
  // Two pictures that agree: one taken while something still settled is
  // taken again, for five seconds at most. Chrome draws a few edges of a busy
  // page a shade differently from one frame to the next, so two that
  // differ in a few scattered pixels agree.
  let last = await shot();
  let apart = 100;
  for (let tries = 0; tries < 12; tries++) {
    await Bun.sleep(400);
    const next = await shot();
    apart = next.equals(last)
      ? 0
      : await pictureDifference(browser, next, last, SETTLED_CHANNEL);
    if (apart < SETTLED) return new Uint8Array(next);
    last = next;
  }
  throw new Error(
    `${entry.name}, ${mode}${phone ? ', phone' : ''}: the picture does not settle, ${apart.toFixed(3)}% of pixels apart`
  );
}

/** How far two takes of one picture may differ and still agree, in
 *  percent of pixels. */
const SETTLED = 0.1;
/** How far a pixel may move in a channel between two takes that agree:
 *  a shade, which WebP spreads over its block from one changed edge. */
const SETTLED_CHANNEL = 12;

/** The share of pixels, in percent, that differ between two pictures of
 *  one `type` (WebP, or PNG as a screenshot gives) by more than `channel`
 *  in any colour channel, read in the page; 100 when their sizes differ. */
export function pictureDifference(
  browser: Driver,
  a: Uint8Array,
  b: Uint8Array,
  channel = 0,
  type: 'webp' | 'png' = 'webp'
): Promise<number> {
  return browser.evaluate<number>(
    `(async () => {
      const read = async b64 => { const img = new Image(); img.src = 'data:image/${type};base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, c.width, c.height); };
      const a = await read(${JSON.stringify(Buffer.from(a).toString('base64'))});
      const b = await read(${JSON.stringify(Buffer.from(b).toString('base64'))});
      if (a.width !== b.width || a.height !== b.height) return 100;
      let n = 0;
      for (let i = 0; i < a.data.length; i += 4)
        if (Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2])) > ${channel}) n++;
      return (100 * n) / (a.width * a.height);
    })()`
  );
}

if (import.meta.main) {
  const only = argument('only')?.split(',');
  mkdirSync(PICTURES, { recursive: true });
  const server = serveSite(join(HERE, 'out'));
  const browser = await openBrowser('chrome', {
    width: PICTURE_SCREEN.width,
    height: PICTURE_SCREEN.height,
  });
  try {
    for (const entry of GALLERY) {
      if (only && !only.includes(entry.name)) continue;
      for (const size of pictureSizes(entry))
        for (const mode of ['light', 'dark'] as const) {
          const bytes = await takePicture(
            browser,
            server.origin,
            entry,
            mode,
            size
          );
          const name = pictureFile(entry.name, mode, size);
          const file = join(PICTURES, name);
          const same =
            existsSync(file) && Buffer.from(bytes).equals(readFileSync(file));
          if (!same) writeFileSync(file, bytes);
          console.log(`${name}${same ? ', the same' : ''}`);
        }
    }
  } finally {
    await browser.close();
    server.stop();
  }
}
