/*
 * The page a diagram is drawn on: the diagram's own size, one SVG unit to
 * three quarters of a point as CSS has it, or a sheet of paper with a
 * margin, the diagram scaled down to fit inside it and centred.
 */
import type { Matrix } from './matrix';

/** A sheet of paper. */
export interface PaperSize {
  /** `a4` (210 by 297 mm), `letter` (8.5 by 11 in) or `a3` (297 by 420
   *  mm), the names of `PAPER_SIZES`. */
  size: keyof typeof PAPER_SIZES;
  /** Absent: the way the diagram is longer, so a wide diagram gets a
   *  landscape sheet. */
  orientation?: 'portrait' | 'landscape';
  /** The space kept clear at each edge, in points (72 to the inch).
   *  Absent: 36, half an inch. */
  margin?: number;
}

/** The paper: `fit` (a page the diagram's own size), a sheet by its
 *  name alone, or a sheet with its orientation and margin. */
export type PdfPaper = 'fit' | PaperSize['size'] | PaperSize;

/** Paper sizes in points, portrait, by name: the one list of sheets, in
 *  the order they are offered. */
export const PAPER_SIZES: Readonly<
  Record<'a4' | 'letter' | 'a3', readonly [number, number]>
> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  a3: [841.89, 1190.55],
};

/** Points per SVG unit, as CSS has a pixel: three quarters of a point. */
export const POINTS_PER_UNIT = 0.75;

/** The longest side a page has in most readers, in points: 200 inches.
 *  A larger page is written in units of `/UserUnit` points. */
export const MAX_PAGE_SIDE = 14_400;

/** Where a drawing goes. */
export interface PageLayout {
  /** The page's size, in the page's own units. */
  width: number;
  height: number;
  /** Points per page unit: 1, or more for a page past `MAX_PAGE_SIDE`. */
  userUnit: number;
  /** SVG units to page units, with the y axis turned up. */
  base: Matrix;
}

/** The page for a drawing whose viewBox is `vb`, `w` by `h` units. Throws
 *  a `RangeError` for a margin that leaves no room. */
export function layoutPage(
  paper: PdfPaper | undefined,
  vb: readonly [number, number, number, number],
  w: number,
  h: number
): PageLayout {
  const [vx, vy, vw, vh] = vb;
  // the viewBox drawn into the width and height, as `meet` does
  const unitScale = Math.min(w / vw, h / vh);
  const ox = (w - vw * unitScale) / 2;
  const oy = (h - vh * unitScale) / 2;
  let pageW: number;
  let pageH: number;
  let k: number;
  let dx: number;
  let dy: number;
  if (paper === undefined || paper === 'fit') {
    pageW = w * POINTS_PER_UNIT;
    pageH = h * POINTS_PER_UNIT;
    k = POINTS_PER_UNIT;
    dx = 0;
    dy = 0;
  } else {
    const sheetPaper: PaperSize =
      typeof paper === 'string' ? { size: paper } : paper;
    const sheet = PAPER_SIZES[sheetPaper.size];
    if (!sheet)
      throw new RangeError(`renderPdf: no paper size ${sheetPaper.size}`);
    const wide =
      sheetPaper.orientation === undefined
        ? w > h
        : sheetPaper.orientation === 'landscape';
    [pageW, pageH] = wide ? [sheet[1], sheet[0]] : [sheet[0], sheet[1]];
    const margin = sheetPaper.margin ?? 36;
    if (!(Number.isFinite(margin) && margin >= 0))
      throw new RangeError(
        `renderPdf: the margin must be a number of points from 0, not ${margin}`
      );
    const roomW = pageW - 2 * margin;
    const roomH = pageH - 2 * margin;
    if (roomW <= 0 || roomH <= 0)
      throw new RangeError(
        `renderPdf: a margin of ${margin} points leaves no room on the page`
      );
    // never larger than the diagram's own size
    k = Math.min(POINTS_PER_UNIT, roomW / w, roomH / h);
    dx = (pageW - w * k) / 2;
    dy = (pageH - h * k) / 2;
  }
  const userUnit = Math.max(1, Math.max(pageW, pageH) / MAX_PAGE_SIDE);
  pageW /= userUnit;
  pageH /= userUnit;
  k /= userUnit;
  dx /= userUnit;
  dy /= userUnit;
  const s = k * unitScale;
  return {
    width: pageW,
    height: pageH,
    userUnit,
    base: [s, 0, 0, -s, dx + k * ox - s * vx, pageH - dy - k * oy + s * vy],
  };
}
