'use client';

import './cards-in-nodes/src/service-map.css';
import App from './cards-in-nodes/src/App';

/** The custom nodes guide's map, with the stylesheet a reader's
 *  `src/main.tsx` loads, since the site never runs that file. */
export function CardsInNodesLive() {
  return <App />;
}
