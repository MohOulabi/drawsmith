/**
 * Where the tests find the bundled fonts: `dist/fonts`, which the tests'
 * setup writes when it is missing. Nothing in the package's entries
 * imports this.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The folder of the bundled font files. */
export const FONT_DIR: string = fileURLToPath(
  new URL('../../dist/fonts/', import.meta.url)
);

/** A bundled font file's bytes. */
export function fontBytes(file: string): Uint8Array {
  return new Uint8Array(readFileSync(`${FONT_DIR}${file}`));
}
