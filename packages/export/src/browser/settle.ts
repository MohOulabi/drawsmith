/*
 * Waiting for an SVG image's own fonts. Safari decodes an SVG drawn
 * through an image before the faces embedded in it have loaded, and draws
 * its text not at all until they have, so a PNG drawn straight after
 * `decode()` has every label missing. The image's fonts cannot be asked
 * about, so the image is drawn small, again and again, against the same
 * SVG with its text left out: once the two differ and two draws in a row
 * agree, the text is drawn and the faces have settled. Chrome draws text
 * at once, so there it costs one wait.
 */

import { parseXml, writeXml, type XmlNode } from '../flatten/xml';

/** The longest side of the small drawings compared, in pixels. */
export const PROBE_SIDE = 512;

/** How many waits at most before the PNG is drawn as it is. */
export const MOST_WAITS = 120;

/** The SVG with every `<text>` element left out, or null when it has
 *  none, so has no text to wait for. */
export function withoutText(svg: string): string | null {
  let found = false;
  const strip = (nodes: XmlNode[]): XmlNode[] =>
    nodes.flatMap((n): XmlNode[] => {
      if (n.kind !== 'element') return [n];
      if (n.name === 'text') {
        found = true;
        return [];
      }
      return [{ ...n, children: strip(n.children) }];
    });
  const out = writeXml(strip(parseXml(svg)));
  return found ? out : null;
}

function same(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Draws with `draw` until its pixels differ from `blank` (the drawing
 * without text) and two draws in a row agree, waiting with `wait` between
 * draws, at most `waits` times. Says whether the text was seen settled.
 */
export async function untilTextDrawn(
  draw: () => ArrayLike<number>,
  blank: ArrayLike<number>,
  wait: () => Promise<void>,
  waits: number = MOST_WAITS
): Promise<boolean> {
  let last: ArrayLike<number> | null = null;
  for (let i = 0; ; i++) {
    const now = draw();
    if (last && !same(now, blank) && same(now, last)) return true;
    if (i >= waits) return false;
    last = now;
    await wait();
  }
}
