import { join } from 'node:path';
import { renderDiagramPng } from '@drawsmith/export/node';
import { SHIPPING_FLOW } from './shipping-flow';

// [!mark font] [!note A font file in your project that has the Japanese letters.]
const JAPANESE = join(process.cwd(), 'fonts/NotoSansJP-Regular.ttf');

// Before: the bundled fonts only. The result's warnings hold glyph-missing.
// [!mark before:3]
export function shippingPngBefore() {
  return renderDiagramPng(SHIPPING_FLOW, { scale: 2 });
}

// After: the same call with the font added after the bundled ones.
// [!mark after:6]
export function shippingPngAfter() {
  return renderDiagramPng(SHIPPING_FLOW, {
    scale: 2,
    fallbackFonts: [JAPANESE], // [!note Each letter the bundled fonts lack is drawn from the first file that has it.]
  });
}
