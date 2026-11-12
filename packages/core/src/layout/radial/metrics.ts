/* Every distance the radial layout uses, in canvas units, in one place. */

/** Horizontal room between the root and a first-level branch. */
export const ROOT_GAP = 64;
/** Horizontal room between a node and its children further out. */
export const LEVEL_GAP = 40;
/** Vertical room between two first-level branches on the same side. */
export const BRANCH_GAP = 28;
/** Vertical room between two siblings deeper down. */
export const SIBLING_GAP = 12;
/** The least room between a branch pulled in towards the root and the
 *  vertical line through the root's centre, so the two sides never meet. */
export const CENTRE_GAP = 24;
/** Vertical room a branch keeps from the root's box before it may be pulled
 *  in towards the root. */
export const ROOT_CLEARANCE = 16;
/** Horizontal room between two trees of a forest. */
export const TREE_GAP = 80;
/** Room on either side of an edge label between its parent and child. */
export const LABEL_PAD = 8;
/** How far a self-loop bows out from its node. */
export const LOOP_REACH = 20;
