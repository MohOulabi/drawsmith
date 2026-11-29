/*
 * The family names a TrueType or OpenType file gives itself, read from its
 * `name` table, so the flattener can keep a family a PNG renderer was given
 * a face for. Pure, with no dependency: WOFF is unpacked by the caller.
 */

import type { PngOptions } from '../png/prepare';

/** Name ids read: the family (1) and the typographic family (16), which a
 *  family with more than four styles gives as its real name. */
const FAMILY_IDS: ReadonlySet<number> = new Set([1, 16]);

function tag(view: DataView, at: number): string {
  return String.fromCharCode(
    view.getUint8(at),
    view.getUint8(at + 1),
    view.getUint8(at + 2),
    view.getUint8(at + 3)
  );
}

/** The family names of the font starting at `start` of `view`. */
function familiesAt(view: DataView, start: number, out: string[]): void {
  const tables = view.getUint16(start + 4);
  for (let t = 0; t < tables; t++) {
    const rec = start + 12 + t * 16;
    if (tag(view, rec) !== 'name') continue;
    const name = view.getUint32(rec + 8);
    const count = view.getUint16(name + 2);
    const strings = name + view.getUint16(name + 4);
    for (let r = 0; r < count; r++) {
      const at = name + 6 + r * 12;
      const platform = view.getUint16(at);
      const id = view.getUint16(at + 6);
      const length = view.getUint16(at + 8);
      const offset = strings + view.getUint16(at + 10);
      if (!FAMILY_IDS.has(id) || offset + length > view.byteLength) continue;
      let text = '';
      if (platform === 0 || platform === 3)
        for (let i = 0; i + 1 < length; i += 2)
          text += String.fromCharCode(view.getUint16(offset + i));
      else if (platform === 1)
        // Mac Roman: the ASCII half is all a family name of this kind uses
        for (let i = 0; i < length; i++)
          text += String.fromCharCode(view.getUint8(offset + i));
      else continue;
      text = text.trim();
      if (text && !out.includes(text)) out.push(text);
    }
    return;
  }
}

/**
 * The family names a TrueType or OpenType font, or each font of a
 * collection, gives in its `name` table, without repeats. Empty for bytes
 * that are not such a font or that it cannot read.
 */
export function fontFamilies(bytes: Uint8Array): string[] {
  const out: string[] = [];
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    if (tag(view, 0) === 'ttcf') {
      const fonts = view.getUint32(8);
      for (let i = 0; i < fonts; i++)
        familiesAt(view, view.getUint32(12 + i * 4), out);
    } else familiesAt(view, 0, out);
  } catch {
    // a short or broken file names no family; the renderer says why
  }
  return out;
}

/** `options` with the families of `fonts` added to those a face is
 *  available for, so text set in them keeps its family. */
export function withFamiliesOf<T extends PngOptions>(
  options: T,
  fonts: readonly Uint8Array[]
): T {
  const names = fonts.flatMap(fontFamilies);
  if (names.length === 0) return options;
  const families = options.families ?? {};
  return {
    ...options,
    families: {
      ...families,
      available: [...(families.available ?? []), ...names],
    },
  };
}
