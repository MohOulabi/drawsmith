// Headless Chrome for the dev checks, through puppeteer-core. Never a
// dependency of the package itself. When CHROME_PATH is set, only that path
// is used; otherwise the standard macOS and Linux paths are tried. When no
// Chrome exists the checks that need it skip and say so.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import {
  DEFAULT_FACE_FILES,
  FALLBACK_FAMILY,
  FAMILY,
  FONTS_DIR,
  fallbackCodePoints,
  rangesOf,
} from './fonts.ts';

/** The font-family value labels are drawn with: Fustat, then the family
 *  behind it. */
export const STACK = `'${FAMILY}', '${FALLBACK_FAMILY}'`;

const CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

export function findChrome(): string | undefined {
  const env = process.env.CHROME_PATH;
  if (env) return existsSync(env) ? env : undefined;
  return CANDIDATES.find(p => existsSync(p));
}

export interface ChromeSession {
  browser: Browser;
  page: Page;
  version: string;
}

/** Opens a blank page with the default faces loaded through FontFace:
 *  Fustat, and Inter Arabic limited to what its tables measure. */
export async function openChrome(path: string): Promise<ChromeSession> {
  const browser = await puppeteer.launch({
    executablePath: path,
    headless: true,
    args: ['--no-first-run', '--no-default-browser-check'],
  });
  const page = await browser.newPage();
  await page.setContent(
    '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>'
  );
  const hex = (n: number) => n.toString(16).toUpperCase();
  const fonts = DEFAULT_FACE_FILES.flatMap(f => [
    {
      family: FAMILY,
      weight: f.weight,
      range: 'U+0-10FFFF',
      b64: readFileSync(join(FONTS_DIR, f.file)).toString('base64'),
    },
    {
      family: FALLBACK_FAMILY,
      weight: f.weight,
      range: rangesOf(fallbackCodePoints(f))
        .map(([a, b]) => `U+${hex(a)}-${hex(b)}`)
        .join(','),
      b64: readFileSync(join(FONTS_DIR, f.fallback)).toString('base64'),
    },
  ]);
  await page.evaluate(async fonts => {
    for (const f of fonts) {
      const bin = Uint8Array.from(atob(f.b64), c => c.charCodeAt(0));
      const face = new FontFace(f.family, bin, {
        weight: String(f.weight),
        unicodeRange: f.range,
      });
      await face.load();
      document.fonts.add(face);
    }
    await document.fonts.ready;
  }, fonts);
  return { browser, page, version: await browser.version() };
}

/** SVG getComputedTextLength of each line, styled as the renderer will:
 *  the default stack, 'calt' and 'liga' off, white space kept. */
export async function svgWidths(
  page: Page,
  lines: string[],
  size: number,
  weight: number,
  italic: boolean
): Promise<number[]> {
  return page.evaluate(
    (lines, size, weight, italic, family) => {
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('width', '8000');
      svg.setAttribute('height', '100');
      document.body.appendChild(svg);
      const style =
        `font-family:${family};font-size:${size}px;font-weight:${weight};` +
        `font-style:${italic ? 'italic' : 'normal'};white-space:pre;` +
        `font-feature-settings:'calt' 0,'liga' 0;`;
      const els = lines.map(t => {
        const el = document.createElementNS(NS, 'text');
        el.setAttribute('x', '0');
        el.setAttribute('y', '50');
        el.setAttribute('style', style);
        el.textContent = t;
        svg.appendChild(el);
        return el;
      });
      const out = els.map(e => e.getComputedTextLength());
      svg.remove();
      return out;
    },
    lines,
    size,
    weight,
    italic,
    STACK
  );
}
