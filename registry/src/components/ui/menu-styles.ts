/*
 * The classes every menu shares: the dropdown menu, the context menu and
 * the select's list. A menu is a floating panel on the float ground, framed
 * in a hairline at the strong rule, with square-cornered rows; the row the
 * hand is on is washed in the hand's colour and nothing else changes.
 */

/** The panel a menu's rows sit in. */
export const MENU_PANEL: string =
  'z-50 min-w-56 overflow-x-hidden overflow-y-auto rounded-soft border border-rule-strong bg-ground-float p-1 text-ui text-ink outline-none float-motion';

/** One row. `data-inset` leaves room at the start for an indicator. */
export const MENU_ITEM: string = [
  'group/menu-item relative flex h-[30px] cursor-default items-center gap-2 rounded-soft px-2.5 text-ui leading-none text-ink outline-none select-none',
  'data-[highlighted]:bg-hand-wash data-[state=open]:bg-hand-wash',
  'data-[disabled]:pointer-events-none data-[disabled]:text-rule-strong',
  'data-[inset]:ps-8',
  "[&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-ink-soft",
].join(' ');

/** Where a check or a dot is drawn, at the start of a row. */
export const MENU_INDICATOR: string =
  'pointer-events-none absolute start-2.5 flex size-4 items-center justify-center';

/** A small heading over a group of rows. */
export const MENU_LABEL: string =
  'px-2.5 pt-1.5 pb-1 text-meta text-ink-soft data-[inset]:ps-8';

/** A hairline between groups of rows. */
export const MENU_SEPARATOR: string = '-mx-1 my-1 h-(--lw-stroke-hair) bg-rule';

/** The keys of a row's shortcut, at its end, in the interface's type.
 *  Keys are set left to right, so their own sides are physical: the
 *  margin and padding are given by the page's direction instead. */
export const MENU_SHORTCUT: string =
  'ml-auto pl-4 rtl:mr-auto rtl:ml-0 rtl:pr-4 rtl:pl-0 font-text text-meta text-ink-soft [unicode-bidi:isolate] group-data-[disabled]/menu-item:text-rule-strong';
