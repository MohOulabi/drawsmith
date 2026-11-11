// The merged font files the tables are built from.
import { join } from 'node:path';

export const FONTS_DIR: string = join(
  import.meta.dir,
  '..',
  '..',
  '..',
  'fonts'
);
export const FAMILY = 'Inter Arabic';

/** The five merged faces: file, CSS weight, italic. */
export const FACE_FILES: [string, number, boolean][] = [
  ['InterArabic-Regular.ttf', 400, false],
  ['InterArabic-Medium.ttf', 500, false],
  ['InterArabic-SemiBold.ttf', 600, false],
  ['InterArabic-Bold.ttf', 700, false],
  ['InterArabic-Italic.ttf', 400, true],
];
