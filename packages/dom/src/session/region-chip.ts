/** The chip's height, its padding at each end and its words' size, and
 *  its gap from the region's box, in screen pixels. A file of its own, so
 *  the overlay's looks read it without loading the session. */
export const REGION_CHIP = { h: 20, pad: 7, font: 11, gap: 4 } as const;

/** How far outside a region's drawn box its hairline and chip stand, in
 *  screen pixels: clear of the handles of what it holds (a lifeline's
 *  header and tail squares, which reach 8 pixels out), so they never read
 *  as handles of the region, which has none since it is always fitted
 *  round what it holds. */
export const REGION_MARGIN = 12;
