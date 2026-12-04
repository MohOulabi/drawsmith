'use client';

import './theme/app/brand.css';
import { BrandDiagrams } from './theme/app/brand-diagrams';

/** The theme page's diagrams, with the brand's stylesheet loaded as the
 *  reader's layout loads it. */
export function ThemeLive() {
  return <BrandDiagrams />;
}
