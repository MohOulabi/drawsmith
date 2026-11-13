/* Every distance the tree layout uses, in canvas units, in one place.
   "Across" is along a row (left to right for `TB`), "down" is from one
   row to the next. */

/** Room across between two siblings. */
export const SIBLING_GAP = 24;
/** Room across between two nodes in a row that are not siblings, and
 *  between the parts of two subtrees further down. */
export const SUBTREE_GAP = 36;
/** Room across between two trees of a forest. */
export const TREE_GAP = 64;
/** The least length of the line from a parent down to the bus, and of the
 *  line from the bus down to a child. */
export const STEM = 22;
/** Room on either side of an edge label along the line it sits on. */
export const LABEL_PAD = 6;
/** How far a stack of leaves is set in from its trunk, at least. */
export const STACK_INDENT = 28;
/** Room down between two leaves in a stack. */
export const STACK_GAP = 12;
/** How close a line may come to a box in a stack, or to the bottom of a
 *  frame, before what is beside it is moved clear. */
export const CLEAR = 8;
