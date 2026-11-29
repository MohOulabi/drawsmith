/**
 * What the kanban reader and writer agree on: the width of a card, the card
 * colour of each priority, the id of the board and of a column's frame, and
 * the space between columns.
 */
import type { PaletteKey } from '../model/types';

/** How wide every card is. */
export const CARD_WIDTH = 240;

/** The card colour for each priority, as the palette names it. */
export const PRIORITIES: Record<string, PaletteKey> = {
  'very high': 'rose',
  high: 'amber',
  low: 'sky',
  'very low': 'slate',
};

/** The id of the frame of the column at `index` that has no id of its
 *  own. */
export function columnId(index: number): string {
  return `column:${index}`;
}

/** The id of the group that holds a board's columns. */
export const BOARD_ID = 'board';

/** Space between one column of a board and the next. */
export const BOARD_GAP = 32;
