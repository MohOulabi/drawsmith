/**
 * What the kanban reader and writer agree on: the width of a card, the card
 * colour of each priority and the id of a column's frame.
 */
import type { PaletteKey } from '../model/types';

/** How wide every header and card is. */
export const CARD_WIDTH = 240;

/** The card colour for each priority, as the palette names it. */
export const PRIORITIES: Record<string, PaletteKey> = {
  'very high': 'rose',
  high: 'amber',
  low: 'sky',
  'very low': 'slate',
};

/** The id of the frame of the column at `index`. */
export function columnId(index: number): string {
  return `column:${index}`;
}
