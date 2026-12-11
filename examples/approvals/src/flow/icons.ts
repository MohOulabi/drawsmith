// The three icons the flow draws that the built-in set has none of, as a
// set of the page's own: a decision as a diamond, a split as one line
// parting into three, and a join as three lines meeting. Named
// `flow:route`, `flow:split` and `flow:join`, and given to the editor
// before the built-in icons, which draw the rest.

import { combineIcons } from '@drawsmith/core/svg';
import { builtinIconSet } from '@drawsmith/icons/all';
import { svgIconSet } from '@drawsmith/icons/svg';

/** One icon on a 24-unit grid, drawn in strokes as the built-ins are. */
function icon(d: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
}

const FLOW = svgIconSet(
  {
    route: icon('M12 3L21 12L12 21L3 12Z'),
    split: icon('M3 12H9M9 12L15 5H21M9 12H21M9 12L15 19H21'),
    join: icon('M3 5H9L15 12H21M3 12H15M3 19H9L15 12'),
  },
  { prefix: 'flow', label: 'Flow' }
);

/** The page's icons, then the built-in ones. */
export const APPROVAL_ICONS = combineIcons([FLOW, builtinIconSet]);
