'use client';

import './theme/src/brand.css';
import App from './theme/src/App';

/** The theme page's diagrams, with the brand's stylesheet loaded as the
 *  reader's `src/main.tsx` loads it. */
export function ThemeLive() {
  return <App />;
}
