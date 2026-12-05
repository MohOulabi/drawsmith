/*
 * The font files every drawing entry starts from: the bundled ones by
 * name, the files a host gives, and those bytes as a plain sfnt. Pure:
 * reading a path or a URL is the entry's, which knows its runtime.
 */
import type { FontSet } from '@drawsmith/core/font-set';
import { isWoff, isWoff2, woffToSfnt } from './woff';

/** The font files this package ships, in the order they are registered:
 *  the four Fustat faces, the four Inter Arabic faces behind them (cut to
 *  the Greek, Cyrillic and symbols Fustat lacks), then the subsets of Noto
 *  Emoji. */
export const BUNDLED_FONT_FILES: readonly string[] = [
  'Fustat-Regular.ttf',
  'Fustat-Medium.ttf',
  'Fustat-SemiBold.ttf',
  'Fustat-Bold.ttf',
  'InterArabicFallback-Regular.ttf',
  'InterArabicFallback-Medium.ttf',
  'InterArabicFallback-SemiBold.ttf',
  'InterArabicFallback-Bold.ttf',
  ...['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'emoji'].map(
    part => `NotoEmoji-${part}.ttf`
  ),
];

/** The oblique faces of the bundled family and of Inter Arabic behind it
 *  (`obliqueFont`), which this package also ships: a PNG entry draws with
 *  them only for a flat SVG holding a run in italic (`leansRuns`). */
export const BUNDLED_OBLIQUE_FILES: readonly string[] = [
  'Fustat-Italic.ttf',
  'Fustat-MediumItalic.ttf',
  'Fustat-SemiBoldItalic.ttf',
  'Fustat-BoldItalic.ttf',
  'InterArabicFallback-Italic.ttf',
  'InterArabicFallback-MediumItalic.ttf',
  'InterArabicFallback-SemiBoldItalic.ttf',
  'InterArabicFallback-BoldItalic.ttf',
];

/** Whether a flat SVG asks for italic text the oblique faces draw: a run
 *  that sets its own slant, which the flattener leaves to a face rather
 *  than skewing its line. */
export function leansRuns(flat: string): boolean {
  return flat.includes('font-style="italic"');
}

/** What a host gives besides the bundled fonts. */
export interface GivenFonts {
  /** Paths or bytes of font files, after the bundled ones. */
  fallbackFonts?: readonly (string | Uint8Array)[] | undefined;
  /** The host's font set, whose faces' files come last. */
  fontSet?: FontSet | undefined;
}

/** The font files a set gives, bytes or paths, in the set's order. */
export function fontSetFileList(
  set: FontSet | undefined
): (Uint8Array | string)[] {
  return (set?.families ?? []).flatMap(f =>
    f.faces.flatMap(x => x.files ?? [])
  );
}

/** Every font file to use besides the bundled ones: `fallbackFonts`, then
 *  the font set's. */
export function givenFontList(options: GivenFonts): (string | Uint8Array)[] {
  return [
    ...(options.fallbackFonts ?? []),
    ...fontSetFileList(options.fontSet),
  ];
}

/**
 * A font file as a plain TrueType or OpenType file: WOFF 1.0 unpacked
 * with `inflate`, anything else as it is. Throws for WOFF2, which needs
 * Brotli and table transforms that are not read here; `who` starts the
 * message.
 */
export function sfntOf(
  bytes: Uint8Array,
  inflate: (data: Uint8Array) => Uint8Array,
  who: string
): Uint8Array {
  if (isWoff2(bytes))
    throw new Error(
      `${who}: WOFF2 fonts cannot be read; pass the TrueType, OpenType or WOFF file`
    );
  return isWoff(bytes) ? woffToSfnt(bytes, inflate) : bytes;
}
