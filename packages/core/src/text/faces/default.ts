// The default set: every face of the bundled Fustat 1.010, with Inter 4.1
// behind each for Greek, Cyrillic and the symbols Fustat lacks, about 34 kB
// gzipped together. Fustat has no italic: an italic label is the upright
// face slanted, which keeps its advances, so it is measured with these. A
// page that uses one weight should import that face's module instead.
import type { FaceData } from '../types';
import { FUSTAT_400 } from './400';
import { FUSTAT_500 } from './500';
import { FUSTAT_600 } from './600';
import { FUSTAT_700 } from './700';

/** Every bundled face, one per weight, for a measurer that draws in all of them. */
export const DEFAULT_FACES: readonly FaceData[] = [
  FUSTAT_400,
  FUSTAT_500,
  FUSTAT_600,
  FUSTAT_700,
];
