// The font files this package ships in dist/fonts for the PNG entries: the
// four Fustat faces and the four Inter Arabic faces behind them (cut to
// the Greek, Cyrillic and symbols Fustat lacks) copied from
// @drawsmith/core's fonts folder, and
// Noto Emoji, the monochrome emoji face, unpacked from the WOFF files of
// @fontsource/noto-emoji into TrueType, which resvg reads. Fontsource
// splits the face into subsets by character range, and each subset is
// written as a file of its own; resvg finds a glyph in whichever of them
// has it. Each family's licence goes with it. Run by the build and, when
// the files are missing, by the tests and the checks.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { obliqueFont, obliqueName } from '../../src/fonts/oblique.ts';
import { woffToSfnt } from '../../src/fonts/woff.ts';

/** The package's own folder. */
export const PACKAGE_DIR: string = join(import.meta.dirname, '..', '..');

/** Where the font files are written. */
export const FONTS_OUT: string = join(PACKAGE_DIR, 'dist', 'fonts');

const CORE_FONTS = join(PACKAGE_DIR, '..', 'core', 'fonts');

const FACES = ['Regular', 'Medium', 'SemiBold', 'Bold'];

/** The default family's files, as core names them: Fustat's faces, then
 *  Inter Arabic's. */
export const CORE_FILES: readonly string[] = [
  ...FACES.map(face => `Fustat-${face}.ttf`),
  ...FACES.map(face => `InterArabicFallback-${face}.ttf`),
];

const LICENSES = ['Fustat-OFL.txt', 'Inter-OFL.txt', 'NotoSansArabic-OFL.txt'];
const EMOJI_WOFF = /^noto-emoji-(\w+)-400-normal\.woff$/;

/** The folder of @fontsource/noto-emoji, as installed. */
function emojiPackage(): string {
  const require = createRequire(join(PACKAGE_DIR, 'package.json'));
  return dirname(require.resolve('@fontsource/noto-emoji/LICENSE'));
}

/** The regular-weight subsets Fontsource ships, in a fixed order. */
function emojiWoffFiles(): string[] {
  return readdirSync(join(emojiPackage(), 'files'))
    .filter(f => EMOJI_WOFF.test(f))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

/** The name an emoji subset is written under. */
function emojiName(woff: string): string {
  return `NotoEmoji-${EMOJI_WOFF.exec(woff)?.[1]}.ttf`;
}

/** Writes every font file and licence into `out`, unless they are all
 *  there already (or `force`). Returns the folder. */
export function writeFonts(out: string = FONTS_OUT, force = false): string {
  const emoji = emojiWoffFiles();
  const wanted = [
    ...CORE_FILES,
    ...CORE_FILES.map(obliqueName),
    ...LICENSES,
    ...emoji.map(emojiName),
    'NotoEmoji-OFL.txt',
  ];
  if (!force && wanted.every(f => existsSync(join(out, f)))) return out;
  mkdirSync(out, { recursive: true });
  for (const f of [...CORE_FILES, ...LICENSES])
    copyFileSync(join(CORE_FONTS, f), join(out, f));
  // the oblique faces a run in italic is drawn with (`fonts/oblique.ts`)
  for (const f of CORE_FILES)
    writeFileSync(
      join(out, obliqueName(f)),
      obliqueFont(new Uint8Array(readFileSync(join(CORE_FONTS, f))))
    );
  const from = emojiPackage();
  for (const f of emoji)
    writeFileSync(
      join(out, emojiName(f)),
      woffToSfnt(new Uint8Array(readFileSync(join(from, 'files', f))), data =>
        inflateSync(data)
      )
    );
  copyFileSync(join(from, 'LICENSE'), join(out, 'NotoEmoji-OFL.txt'));
  return out;
}
