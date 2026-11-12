// Vitest's global set-up: the PNG tests draw with the fonts a build writes
// to dist/fonts, so they are written first when missing.
import { writeFonts } from './fonts.ts';

export function setup(): void {
  writeFonts();
}
