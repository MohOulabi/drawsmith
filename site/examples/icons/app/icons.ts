import { combineIcons } from '@drawsmith/core/svg'; // [!mark import]
import { builtinIconSet } from '@drawsmith/icons/all';
import { svgIconSet } from '@drawsmith/icons/svg';

// [!mark files:4] [!note Each value is a whole SVG file as text. Paste it, or read the file on your server and pass the text down.]
const till =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 10h16v10H4z"/><path d="M8 10V4h8v6"/><path d="M9 15h6"/></svg>';
const parcel =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5"/><path d="M12 13v8"/></svg>';

// [!mark own] [!note A node names these as acme:till and acme:parcel.]
const acme = svgIconSet({ till, parcel }, { prefix: 'acme', label: 'Acme' });

// [!mark combine] [!note Made once, outside any component, so every render gets the same set.]
export const icons = combineIcons([acme, builtinIconSet]);
