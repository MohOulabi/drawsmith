// The default set: every face of the bundled "Inter Arabic" (Inter 4.1 with
// Noto Sans Arabic 2.013), about 55 kB gzipped together. A page that uses
// one weight should import that face's module instead.
import type { FaceData } from '../types';
import { INTER_ARABIC_400 } from './400';
import { INTER_ARABIC_400_ITALIC } from './400-italic';
import { INTER_ARABIC_500 } from './500';
import { INTER_ARABIC_600 } from './600';
import { INTER_ARABIC_700 } from './700';

export const DEFAULT_FACES: readonly FaceData[] = [
  INTER_ARABIC_400,
  INTER_ARABIC_500,
  INTER_ARABIC_600,
  INTER_ARABIC_700,
  INTER_ARABIC_400_ITALIC,
];
