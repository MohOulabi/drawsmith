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

/* Each bundled file by its own literal URL, so a bundler that copies the
   files a module names (Vite, webpack, Turbopack) copies and maps each
   one: Turbopack gives every file of a URL with a part filled in at run
   time the first match. A server bundle may give the copy a page's
   address, which a server cannot read (webpack in a route, either of
   Next.js's bundlers in a Server Component), so there the file beside the
   module comes next. */
const BUNDLED: Record<string, () => URL> = {
  'Fustat-Regular.ttf': () =>
    new URL('../fonts/Fustat-Regular.ttf', import.meta.url),
  'Fustat-Medium.ttf': () =>
    new URL('../fonts/Fustat-Medium.ttf', import.meta.url),
  'Fustat-SemiBold.ttf': () =>
    new URL('../fonts/Fustat-SemiBold.ttf', import.meta.url),
  'Fustat-Bold.ttf': () => new URL('../fonts/Fustat-Bold.ttf', import.meta.url),
  'InterArabicFallback-Regular.ttf': () =>
    new URL('../fonts/InterArabicFallback-Regular.ttf', import.meta.url),
  'InterArabicFallback-Medium.ttf': () =>
    new URL('../fonts/InterArabicFallback-Medium.ttf', import.meta.url),
  'InterArabicFallback-SemiBold.ttf': () =>
    new URL('../fonts/InterArabicFallback-SemiBold.ttf', import.meta.url),
  'InterArabicFallback-Bold.ttf': () =>
    new URL('../fonts/InterArabicFallback-Bold.ttf', import.meta.url),
  'NotoEmoji-0.ttf': () => new URL('../fonts/NotoEmoji-0.ttf', import.meta.url),
  'NotoEmoji-1.ttf': () => new URL('../fonts/NotoEmoji-1.ttf', import.meta.url),
  'NotoEmoji-2.ttf': () => new URL('../fonts/NotoEmoji-2.ttf', import.meta.url),
  'NotoEmoji-3.ttf': () => new URL('../fonts/NotoEmoji-3.ttf', import.meta.url),
  'NotoEmoji-4.ttf': () => new URL('../fonts/NotoEmoji-4.ttf', import.meta.url),
  'NotoEmoji-5.ttf': () => new URL('../fonts/NotoEmoji-5.ttf', import.meta.url),
  'NotoEmoji-6.ttf': () => new URL('../fonts/NotoEmoji-6.ttf', import.meta.url),
  'NotoEmoji-7.ttf': () => new URL('../fonts/NotoEmoji-7.ttf', import.meta.url),
  'NotoEmoji-8.ttf': () => new URL('../fonts/NotoEmoji-8.ttf', import.meta.url),
  'NotoEmoji-9.ttf': () => new URL('../fonts/NotoEmoji-9.ttf', import.meta.url),
  'NotoEmoji-10.ttf': () =>
    new URL('../fonts/NotoEmoji-10.ttf', import.meta.url),
  'NotoEmoji-emoji.ttf': () =>
    new URL('../fonts/NotoEmoji-emoji.ttf', import.meta.url),
};

/* The module's own URL, held apart so that no bundler reads the URLs
   made from it as files to copy. */
const HERE: string = import.meta.url;

/** The folder of the bundled font files, as this module finds it: beside
 *  the built entry, or, running from source, where a build wrote them. */
function defaultFolders(): Folder[] {
  // running from source, the fonts are where a build wrote them
  if (/\/src\/pdf\/[^/]*$/.test(HERE))
    return [file => new URL(`../../dist/fonts/${file}`, HERE)];
  /* On a server, the bundled files are read only from the file system.
     A server bundle may give them a page's address (Next.js's in a Server
     Component), which no server answers, and while Next.js prerenders a
     page such a request waits for ever. */
  const server =
    (globalThis as { location?: unknown }).location === undefined &&
    (globalThis as { process?: { versions?: { node?: string } } }).process
      ?.versions?.node !== undefined;
  const readable = (url: URL): URL => {
    if (server && url.protocol !== 'file:')
      throw new Error(`the bundler moved it to ${url.href}`);
    return url;
  };
  return [
    file => {
      const url = BUNDLED[file];
      if (!url) throw new Error(`renderPdf: no bundled font ${file}`);
      return readable(url());
    },
    file => readable(new URL(`../fonts/${file}`, HERE)),
  ];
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
  // A bundler that copied the file may have given it an address only a
  // page can read, as Next.js does in a Server Component.
  throw new Error(
    `the bundled font ${file} could not be read: ${(failure instanceof Error ? failure.message : String(failure)).replace(/\.+$/, '')}. A server bundle that moves it stops it: in Next.js, list '@drawsmith/export' in serverExternalPackages, or give fontFolder`,
    { cause: failure }
  );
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
