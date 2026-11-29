/*
 * The faces a PDF can set text in: the bundled ones (Fustat, Inter Arabic
 * behind it, and Noto Emoji), each file read only when a character asks
 * for it, then the files the host gives in `fallbackFonts`, then the
 * faces of its font set. Files are read where the code runs: the bundled
 * ones from `dist/fonts` beside this entry, by path on a server and by
 * URL in a page, or from the folder the host names.
 */
import type { FontSet } from '@drawsmith/core/font-set';
import { unzlibSync } from 'fflate';
import {
  DEFAULT_EMOJI_FAMILY,
  DEFAULT_FALLBACK_FAMILY,
  DEFAULT_FONT_FAMILY,
} from '../flatten/fonts';
import { sfntOf } from '../fonts/files';
import { readFontFile } from './font/sfnt';
import { readFontSource } from './load';
import { type FaceSource, faceSource, rangesOf } from './text/faces';

const WEIGHT_NAMES: readonly [number, string][] = [
  [400, 'Regular'],
  [500, 'Medium'],
  [600, 'SemiBold'],
  [700, 'Bold'],
];

const EMOJI_PARTS: readonly string[] = [
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'emoji',
];

/** The folder of the bundled font files, as this module finds it: beside
 *  the built entry, or, running from source, where a build wrote them. */
function defaultFolders(): Folder[] {
  // running from source, the fonts are where a build wrote them
  if (/\/src\/pdf\/[^/]*$/.test(import.meta.url))
    return [file => new URL(`../../dist/fonts/${file}`, import.meta.url)];
  return [file => new URL(`../fonts/${file}`, import.meta.url)];
}

/** Where a file of a folder is. */
type Folder = (file: string) => string | URL;

/** A folder the host names: a URL, or a path on a server. */
function givenFolder(folder: string | URL): Folder {
  if (folder instanceof URL || /^[a-z][a-z0-9+.-]*:\/\//i.test(folder)) {
    const base = new URL(String(folder).replace(/\/?$/, '/'));
    return file => new URL(file, base);
  }
  const location = (globalThis as { location?: { href: string } }).location;
  if (location) {
    const base = new URL(folder.replace(/\/?$/, '/'), location.href);
    return file => new URL(file, base);
  }
  return file => `${folder.replace(/[\\/]?$/, '/')}${file}`;
}

/** Reads a bundled file from the first folder that has it. */
async function readBundled(
  folders: readonly Folder[],
  file: string
): Promise<Uint8Array> {
  let failure: unknown;
  for (const folder of folders)
    try {
      return await readFontSource(folder(file), 'renderPdf');
    } catch (error) {
      failure ??= error;
    }
  throw failure instanceof Error
    ? failure
    : new Error(`renderPdf: the bundled font ${file} could not be read`);
}

function unpack(bytes: Uint8Array): Uint8Array {
  return sfntOf(bytes, unzlibSync, 'renderPdf');
}

/** What the faces are made from. */
export interface SourceOptions {
  fallbackFonts?: readonly (string | Uint8Array)[] | undefined;
  fontSet?: FontSet | undefined;
  fontFolder?: string | URL | undefined;
}

/** The faces, and the families to try, in order, for a character the
 *  text's own families lack. */
export async function fontSources(options: SourceOptions): Promise<{
  sources: FaceSource[];
  fallbacks: string[];
}> {
  const folders =
    options.fontFolder === undefined
      ? defaultFolders()
      : [givenFolder(options.fontFolder)];
  const sources: FaceSource[] = [];
  const bundled = (family: string, file: string, weight: number) =>
    sources.push(
      faceSource(family, weight, false, () =>
        readBundled(folders, file).then(unpack)
      )
    );
  for (const [w, n] of WEIGHT_NAMES)
    bundled(DEFAULT_FONT_FAMILY, `Fustat-${n}.ttf`, w);
  for (const [w, n] of WEIGHT_NAMES)
    bundled(DEFAULT_FALLBACK_FAMILY, `InterArabicFallback-${n}.ttf`, w);
  for (const part of EMOJI_PARTS)
    bundled(DEFAULT_EMOJI_FAMILY, `NotoEmoji-${part}.ttf`, 400);
  const fallbacks = [
    DEFAULT_FONT_FAMILY,
    DEFAULT_FALLBACK_FAMILY,
    DEFAULT_EMOJI_FAMILY,
  ];
  // the host's files, read now, since their families are inside them
  for (const given of options.fallbackFonts ?? []) {
    const bytes = unpack(
      typeof given === 'string'
        ? await readFontSource(given, 'renderPdf')
        : given
    );
    readFontFile(bytes).forEach((face, index) => {
      for (const family of face.families) {
        sources.push(
          faceSource(
            family,
            face.weight,
            face.italic,
            async () => bytes,
            undefined,
            index
          )
        );
        if (!fallbacks.includes(family)) fallbacks.push(family);
      }
    });
  }
  for (const family of options.fontSet?.families ?? []) {
    for (const face of family.faces) {
      const count = Math.max(face.files?.length ?? 0, face.urls?.length ?? 0);
      for (let i = 0; i < count; i++) {
        const file = face.files?.[i] ?? face.urls?.[i];
        if (file === undefined) continue;
        sources.push(
          faceSource(
            family.name,
            face.weight,
            face.italic,
            async () =>
              unpack(
                typeof file === 'string'
                  ? await readFontSource(file, 'renderPdf')
                  : file
              ),
            rangesOf(face.unicodeRange?.[i])
          )
        );
      }
    }
    if (!fallbacks.includes(family.name)) fallbacks.push(family.name);
  }
  return { sources, fallbacks };
}
