// The PDF writer over a list of SVGs, hashed. It is bundled once and run
// unchanged in Node, Bun and Chrome by the determinism check, with
// harfbuzzjs left out of the bundle and loaded where it is installed (an
// import map in Chrome); only where the bundled fonts are read from
// differs.
import { type PdfPage, renderPdf } from '../../src/pdf/index.ts';

export interface PdfInput {
  name: string;
  /** One SVG, or the pages of a PDF of several. */
  svg: string | PdfPage[];
  options: { colors?: 'light' | 'dark'; background?: boolean };
}

export interface PdfRun {
  inputs: number;
  bytes: number;
  /** One hash per input, to find the one that differs. */
  perInput: string[];
}

/** FNV-1a over bytes, as 8 hex digits. */
function hash(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

export async function runPdf(
  inputs: PdfInput[],
  fontFolder: string
): Promise<PdfRun> {
  const perInput: string[] = [];
  let bytes = 0;
  for (const input of inputs) {
    const options = { ...input.options, fontFolder };
    const { pdf } =
      typeof input.svg === 'string'
        ? await renderPdf(input.svg, options)
        : await renderPdf(input.svg, options);
    perInput.push(hash(pdf));
    bytes += pdf.length;
  }
  return { inputs: inputs.length, bytes, perInput };
}
